import cors from "cors";
import express from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import multer from "multer";
import { z } from "zod";
import { allowRoles, requireUser } from "./auth.js";
import { createUserClient, supabase } from "./lib/supabase.js";
import { processFeedback, type FeedbackSource } from "./lib/ai/pipeline.js";
import type { CatalogueProduct } from "./lib/ai/product-matcher.js";
import { transcribeAudio } from "./lib/ai/transcribe.js";
import { extractDocument, type VisionImage } from "./lib/ai/vision.js";
import { FeedbackInputSchema, isPhotoUploadAllowed } from "./feedback-input.js";
import { generateDecisionActions } from "./services/actions.js";

const MAX_AUDIO_BYTES = 4 * 1024 * 1024;
const MAX_IMAGE_BYTES = 950_000;
const MAX_FILES = 4;
const BUCKET = process.env.MEDIA_BUCKET ?? "feedback-media";
const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const AUDIO_TYPES = new Set(["audio/webm", "audio/mp4", "audio/m4a", "audio/mpeg"]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_AUDIO_BYTES,
    files: MAX_FILES,
    fields: 4,
  },
  fileFilter(_request, file, callback) {
    if (IMAGE_TYPES.has(file.mimetype) || AUDIO_TYPES.has(file.mimetype)) {
      callback(null, true);
      return;
    }
    callback(new Error("Format média non pris en charge."));
  },
});

export const app = express();
app.disable("x-powered-by");
app.use(helmet());
app.use(cors({
  origin: (origin, callback) => {
    const allowed = new Set([
      "http://localhost:3000",
      "http://localhost:19006",
      process.env.PORTAL_ORIGIN,
    ].filter((value): value is string => Boolean(value)));
    if (!origin || allowed.has(origin)) callback(null, true);
    else callback(new Error("Origine non autorisée."));
  },
  credentials: true,
}));
app.use(express.json({ limit: "64kb" }));
app.use(rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: "draft-8", legacyHeaders: false }));

app.get("/health", (_request, response) => {
  response.json({ status: "ok", service: "pharmaradar-api" });
});

app.get("/api/me", requireUser, (request, response) => {
  response.json({ user: request.user });
});

app.get("/api/me/summary", requireUser, allowRoles("msr"), async (request, response) => {
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const { data, error } = await supabase
    .from("feedbacks")
    .select("id, doctor_id, product_label_ai")
    .eq("msr_id", request.user!.id)
    .gte("created_at", since)
    .eq("processing_status", "completed")
    .limit(5000);
  if (error) throw error;
  const rows = data ?? [];
  const categoriesByFeedback = await getCategoriesByFeedback(rows.map((row) => row.id));
  const categorySlugs = [...categoriesByFeedback.values()].flat();
  response.json({
    period_start: since,
    observation_count_30d: rows.length,
    categories: {
      concurrence: categorySlugs.filter((slug) => slug === "concurrence").length,
      visites_medicales: rows.filter((row) => row.doctor_id !== null).length,
      produits_sothema: rows.filter((row) => row.product_label_ai !== null).length,
    },
  });
});

app.get("/api/doctors", requireUser, async (request, response) => {
  if (request.user?.role === "msr") {
    const { data, error } = await supabase
      .from("msr_doctors")
      .select("visit_frequency_days, doctor:doctors!inner(id, full_name, specialty, city, priority, is_active)")
      .eq("msr_id", request.user.id)
      .eq("doctor.is_active", true);
    if (error) throw error;
    response.json({ doctors: (data ?? []).map((row) => ({
      ...(Array.isArray(row.doctor) ? row.doctor[0] : row.doctor),
      visit_frequency_days: row.visit_frequency_days,
    })) });
    return;
  }
  if (request.user?.role !== "marketing" && request.user?.role !== "admin") {
    response.status(403).json({ error: "Accès interdit." });
    return;
  }
  const { data, error } = await supabase
    .from("doctors")
    .select("id, full_name, specialty, city, priority, is_active")
    .eq("is_active", true)
    .order("full_name");
  if (error) throw error;
  response.json({ doctors: data ?? [] });
});

app.get("/api/products", requireUser, allowRoles("marketing", "admin"), async (_request, response) => {
  const [{ data: products, error: productError }, { data: segments, error: segmentError }] =
    await Promise.all([
      supabase.from("products").select("id, name, brand, segment_id, form_hint, presentations, active").order("brand"),
      supabase.from("therapeutic_segments").select("id, name").order("name"),
    ]);
  if (productError) throw productError;
  if (segmentError) throw segmentError;
  const segmentById = new Map((segments ?? []).map((segment) => [segment.id, segment.name]));
  response.json({
    products: (products ?? []).map((product) => ({
      ...product,
      brand: product.brand ?? product.name,
      segment_name: product.segment_id ? segmentById.get(product.segment_id) ?? null : null,
    })),
  });
});

app.get("/api/observations", requireUser, async (request, response) => {
  const query = supabase
    .from("feedbacks")
    .select(`
      id, created_at, source, processing_status, raw_text_anonymized, doctor_id,
      product_id, product_label_ai, segment_id, doctor_specialty,
      objection_or_need, competitor_mentioned, sentiment,
      adverse_event, adverse_event_excerpt, needs_review, review_reasons,
      document_image_paths, audio_path, doctor:doctors(full_name, specialty, city),
      feedback_categories(categories(slug, label_fr))
    `)
    .order("created_at", { ascending: false })
    .limit(1000);
  if (request.user?.role === "msr") query.eq("msr_id", request.user.id);
  else if (request.user?.role !== "marketing" && request.user?.role !== "admin") {
    response.status(403).json({ error: "Accès interdit." });
    return;
  }
  const { data, error } = await query;
  if (error) throw error;
  response.json({ observations: data ?? [] });
});

app.get("/api/overview", requireUser, allowRoles("marketing", "admin"), async (_request, response) => {
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const { data, error } = await supabase
    .from("feedbacks")
    .select("id, created_at, competitor_mentioned, product_label_ai, doctor_id, adverse_event")
    .gte("created_at", since)
    .eq("processing_status", "completed")
    .limit(5000);
  if (error) throw error;
  const rows = data ?? [];
  const categoriesByFeedback = await getCategoriesByFeedback(rows.map((row) => row.id));
  const categorySlugs = [...categoriesByFeedback.values()].flat();
  response.json({
    period_start: since,
    total_observations: rows.length,
    pillars: {
      concurrence: categorySlugs.filter((slug) => slug === "concurrence").length,
      medecins: rows.filter((row) => row.doctor_id !== null).length,
      produits_sothema: rows.filter((row) => row.product_label_ai !== null).length,
    },
    vigilance: rows.filter((row) => row.adverse_event).length,
  });
});

app.get("/api/actions", requireUser, allowRoles("marketing", "admin"), async (_request, response) => {
  const { data, error } = await supabase
    .from("decision_actions")
    .select("id, created_at, priority, title, action, source_feedback_id:feedback_id")
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) throw error;
  const sourceIds = (data ?? []).map((row) => row.source_feedback_id);
  const { data: sources, error: sourcesError } = sourceIds.length
    ? await supabase
        .from("feedbacks")
        .select("id, created_at, raw_text_anonymized, doctor_id")
        .in("id", sourceIds)
    : { data: [], error: null };
  if (sourcesError) throw sourcesError;
  const sourceById = new Map((sources ?? []).map((source) => [source.id, source]));
  response.setHeader("Cache-Control", "no-store");
  response.json({
    actions: (data ?? []).map((row) => {
      const source = sourceById.get(row.source_feedback_id);
      return {
        ...row,
        source_observation_ids: source ? [source.id] : [],
        sources: source ? [{
          id: source.id,
          created_at: source.created_at,
          excerpt: source.raw_text_anonymized,
          doctor_id: source.doctor_id,
        }] : [],
      };
    }),
  });
});

app.get("/api/alerts", requireUser, allowRoles("marketing", "admin"), async (_request, response) => {
  const { data: alerts, error: alertError } = await supabase
    .from("alerts")
    .select("id, feedback_id, status, created_at, treated_at")
    .order("created_at", { ascending: false })
    .limit(1000);
  if (alertError) throw alertError;
  const feedbackIds = (alerts ?? []).map((alert) => alert.feedback_id);
  const { data: feedbacks, error: feedbackError } = feedbackIds.length
    ? await supabase
        .from("feedbacks")
        .select("id, created_at, raw_text_anonymized, adverse_event_excerpt, product_label_ai, competitor_mentioned, doctor_id")
        .in("id", feedbackIds)
    : { data: [], error: null };
  if (feedbackError) throw feedbackError;
  const feedbackById = new Map((feedbacks ?? []).map((feedback) => [feedback.id, feedback]));
  response.json({
    alerts: (alerts ?? []).map((alert) => ({ ...alert, observation: feedbackById.get(alert.feedback_id) ?? null })),
  });
});

app.get("/api/admin/users", requireUser, allowRoles("marketing", "admin"), async (_request, response) => {
  const { data: authData, error: authError } = await supabase.auth.admin.listUsers({ page: 1, perPage: 200 });
  if (authError) throw authError;
  const ids = authData.users.map((user) => user.id);
  const { data: profiles, error: profilesError } = ids.length
    ? await supabase.from("profiles").select("id, full_name, role, region").in("id", ids)
    : { data: [], error: null };
  if (profilesError) throw profilesError;
  const profileById = new Map((profiles ?? []).map((profile) => [profile.id, profile]));
  response.json({
    users: authData.users.map((user) => ({
      ...(profileById.get(user.id) ?? { full_name: "", role: "msr", region: null }),
      id: user.id,
      email: user.email,
    })),
  });
});

app.patch("/api/admin/users/:id", requireUser, allowRoles("admin"), async (request, response) => {
  const id = z.string().uuid().safeParse(request.params.id);
  const body = z.object({ role: z.enum(["msr", "marketing", "admin"]) }).safeParse(request.body);
  if (!id.success || !body.success) {
    response.status(400).json({ error: "Utilisateur ou rôle invalide." });
    return;
  }
  const { data: previous, error: readError } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", id.data)
    .maybeSingle();
  if (readError) throw readError;
  if (!previous) {
    response.status(404).json({ error: "Utilisateur introuvable." });
    return;
  }
  const { error: updateError } = await supabase
    .from("profiles")
    .update({ role: body.data.role })
    .eq("id", id.data);
  if (updateError) throw updateError;
  const { error: auditError } = await supabase.from("audit_log").insert({
    actor_id: request.user!.id,
    entity_type: "profile",
    entity_id: id.data,
    action: "update",
    changes: { role: { old: previous.role, new: body.data.role } },
  });
  if (auditError) throw auditError;
  response.json({ updated: true });
});

app.get("/api/admin/audit", requireUser, allowRoles("marketing", "admin"), async (_request, response) => {
  const [{ data: changes, error: changeError }, { data: media, error: mediaError }] = await Promise.all([
    supabase.from("audit_log").select("id, actor_id, entity_type, entity_id, action, changes, created_at").order("created_at", { ascending: false }).limit(500),
    supabase.from("media_access_log").select("id, actor_id, feedback_id, media_kind, action, created_at").order("created_at", { ascending: false }).limit(500),
  ]);
  if (changeError) throw changeError;
  if (mediaError) throw mediaError;
  response.json({ changes: changes ?? [], media: media ?? [] });
});

app.patch("/api/observations/:id", requireUser, allowRoles("marketing", "admin"), async (request, response) => {
  const id = z.string().uuid().safeParse(request.params.id);
  const body = z.object({ corrections: z.record(z.string(), z.unknown()) }).safeParse(request.body);
  if (!id.success || !body.success) {
    response.status(400).json({ error: "Les corrections sont invalides." });
    return;
  }
  const accessToken = request.accessToken;
  if (!accessToken) {
    response.status(401).json({ error: "Authentification requise." });
    return;
  }
  const { error } = await createUserClient(accessToken).rpc("correct_feedback", {
    target_feedback_id: id.data,
    corrections: body.data.corrections,
  });
  if (error) {
    response.status(400).json({ error: "La correction n’a pas pu être enregistrée." });
    return;
  }
  response.json({ updated: true });
});

app.post(
  "/api/feedback",
  requireUser,
  allowRoles("msr"),
  upload.fields([{ name: "images", maxCount: 3 }, { name: "audio", maxCount: 1 }]),
  async (request, response) => {
    const parsed = FeedbackInputSchema.safeParse(request.body);
    if (!parsed.success) {
      response.status(400).json({ error: "Le contenu de l’observation est invalide." });
      return;
    }
    const files = request.files as Record<string, Express.Multer.File[]>;
    const images = files.images ?? [];
    const audio = files.audio?.[0] ?? null;
    if (images.length > 3 || (!parsed.data.text.trim() && !audio && images.length === 0)) {
      response.status(400).json({ error: "Ajoutez un texte, une note vocale ou une photo." });
      return;
    }
    if (!isPhotoUploadAllowed(images.length, parsed.data.photo_privacy_confirmed)) {
      response.status(400).json({ error: "Confirmez que la photo ne contient aucun patient ou renseignement identifiable." });
      return;
    }
    if (images.some((image) => image.size > MAX_IMAGE_BYTES)) {
      response.status(413).json({ error: "Chaque photo doit faire moins de 950 Ko." });
      return;
    }
    if (images.some((image) => !IMAGE_TYPES.has(image.mimetype))) {
      response.status(415).json({ error: "Format photo non pris en charge." });
      return;
    }
    if (audio && (!AUDIO_TYPES.has(audio.mimetype) || audio.size > MAX_AUDIO_BYTES)) {
      response.status(415).json({ error: "Format ou taille de note vocale non pris en charge." });
      return;
    }

    const doctorId = parsed.data.doctor_id || null;
    let doctorContext: { id: string; full_name: string; specialty: string; city: string | null } | null = null;
    if (doctorId) {
      const { data: portfolio, error: portfolioError } = await supabase
        .from("msr_doctors")
        .select("doctor:doctors!inner(id, full_name, specialty, city, is_active)")
        .eq("msr_id", request.user!.id)
        .eq("doctor_id", doctorId)
        .eq("doctors.is_active", true)
        .maybeSingle();
      if (portfolioError) throw portfolioError;
      const candidate = Array.isArray(portfolio?.doctor) ? portfolio.doctor[0] : portfolio?.doctor;
      if (!candidate) {
        response.status(403).json({ error: "Ce médecin n’appartient pas à votre portefeuille." });
        return;
      }
      doctorContext = candidate;
    }

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("region")
      .eq("id", request.user!.id)
      .single();
    if (profileError) throw profileError;

    const source = feedbackSource({ audio, images, text: parsed.data.text });
    const { data: created, error: insertError } = await supabase
      .from("feedbacks")
      .insert({
        msr_id: request.user!.id,
        source,
        raw_text_anonymized: "",
        region: profile.region ?? "Non renseignée",
        doctor_id: doctorContext?.id ?? null,
        processing_status: "pending",
      })
      .select("id")
      .single();
    if (insertError) throw insertError;

    const imagePaths: string[] = [];
    const uploadedPaths: string[] = [];
    try {
      for (const [index, image] of images.entries()) {
        const path = `${request.user!.id}/${created.id}/image-${index + 1}.${extensionFor(image.mimetype)}`;
        await uploadMedia(path, image);
        imagePaths.push(path);
        uploadedPaths.push(path);
      }
      let audioPath: string | null = null;
      if (audio) {
        audioPath = `${request.user!.id}/${created.id}/audio.${extensionFor(audio.mimetype)}`;
        await uploadMedia(audioPath, audio);
        uploadedPaths.push(audioPath);
      }
      const { error: mediaUpdateError } = await supabase
        .from("feedbacks")
        .update({ document_image_paths: imagePaths, audio_path: audioPath })
        .eq("id", created.id);
      if (mediaUpdateError) throw mediaUpdateError;

      void processAndStore({
        feedbackId: created.id,
        msrId: request.user!.id,
        source,
        text: parsed.data.text,
        audio,
        images,
        doctorContext,
      });
      response.status(202).json({ observation_id: created.id, processing_status: "pending" });
    } catch (error) {
      if (uploadedPaths.length) {
        const { error: cleanupError } = await supabase.storage.from(BUCKET).remove(uploadedPaths);
        if (cleanupError) console.error("Nettoyage des médias incomplet.", cleanupError);
      }
      await supabase.from("feedbacks").update({ processing_status: "error" }).eq("id", created.id);
      throw error;
    }
  },
);

app.get("/api/media/:feedbackId/:kind", requireUser, async (request, response) => {
  const { feedbackId, kind } = request.params;
  if (kind !== "audio" && kind !== "image") {
    response.status(400).json({ error: "Type de média invalide." });
    return;
  }
  const { data: feedback, error } = await supabase
    .from("feedbacks")
    .select("id, msr_id, document_image_paths, audio_path")
    .eq("id", feedbackId)
    .maybeSingle();
  if (error) throw error;
  if (!feedback || (request.user?.role === "msr" && feedback.msr_id !== request.user.id)) {
    response.status(404).json({ error: "Média introuvable." });
    return;
  }
  if (request.user?.role !== "msr" && request.user?.role !== "marketing" && request.user?.role !== "admin") {
    response.status(403).json({ error: "Accès interdit." });
    return;
  }
  const imagePaths: string[] = feedback.document_image_paths ?? [];
  const audioPath: string | null = feedback.audio_path ?? null;
  const paths = kind === "audio" ? [audioPath].filter((path): path is string => Boolean(path)) : imagePaths;
  if (paths.length === 0) {
    response.status(404).json({ error: "Aucun média disponible." });
    return;
  }
  const requestedIndex = Number(request.query.index ?? 0);
  if (!Number.isInteger(requestedIndex) || requestedIndex < 0 || requestedIndex >= paths.length) {
    response.status(400).json({ error: "Index média invalide." });
    return;
  }
  const path = paths[requestedIndex];
  const { data: media, error: downloadError } = await supabase.storage.from(BUCKET).download(path);
  if (downloadError) throw downloadError;
  const { error: logError } = await supabase.from("media_access_log").insert({
    actor_id: request.user!.id,
    feedback_id: feedback.id,
    media_kind: kind,
    action: "download",
  });
  if (logError) throw logError;
  const extension = path.split(".").pop()?.toLowerCase();
  const contentType = extension === "png" ? "image/png"
    : extension === "webp" ? "image/webp"
      : extension === "m4a" ? "audio/mp4"
        : extension === "mp3" ? "audio/mpeg"
          : extension === "webm" ? "audio/webm"
            : "image/jpeg";
  response.setHeader("Content-Type", contentType);
  response.setHeader("Cache-Control", "private, no-store");
  response.setHeader("Content-Disposition", "inline");
  response.send(Buffer.from(await media.arrayBuffer()));
});

app.get("/api/export.csv", requireUser, allowRoles("marketing", "admin"), async (_request, response) => {
  const { data, error } = await supabase
    .from("feedbacks")
    .select("id, created_at, source, raw_text_anonymized, product_label_ai, competitor_mentioned, doctor_specialty, objection_or_need, sentiment")
    .order("created_at", { ascending: false })
    .limit(10_000);
  if (error) throw error;
  const categoriesByFeedback = await getCategoriesByFeedback((data ?? []).map((row) => row.id), true);
  const headers = ["id", "date", "source", "observation", "produit_sothema", "concurrent", "specialite_medecin", "besoin", "sentiment", "categories"];
  const rows = (data ?? []).map((row) => [
    row.id,
    row.created_at,
    row.source,
    row.raw_text_anonymized,
    row.product_label_ai,
    row.competitor_mentioned,
    row.doctor_specialty,
    row.objection_or_need,
    row.sentiment,
    categoriesByFeedback.get(row.id)?.join("|"),
  ]);
  const csv = [headers, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
  response.type("text/csv; charset=utf-8");
  response.attachment("pharmaradar-observations.csv");
  response.send(`\uFEFF${csv}`);
});

app.use((error: unknown, _request: express.Request, response: express.Response, _next: express.NextFunction) => {
  void _next;
  if (error instanceof multer.MulterError) {
    response.status(error.code === "LIMIT_FILE_SIZE" ? 413 : 400).json({ error: "Fichier trop volumineux ou requête invalide." });
    return;
  }
  console.error("Erreur API PharmaRadar.", error);
  response.status(500).json({ error: "Une erreur est survenue pendant le traitement." });
});

async function processAndStore(input: {
  feedbackId: string;
  msrId: string;
  source: FeedbackSource;
  text: string;
  audio: Express.Multer.File | null;
  images: Express.Multer.File[];
  doctorContext: { id: string; full_name: string; specialty: string; city: string | null } | null;
}) {
  try {
    const [{ data: productRows, error: productsError }, { data: categoryRows, error: categoriesError }] =
      await Promise.all([
        supabase.from("products").select("id, brand, segment_id, form_hint, presentations, therapeutic_segments(name)").eq("active", true),
        supabase.from("categories").select("id, slug").eq("active", true),
      ]);
    if (productsError) throw productsError;
    if (categoriesError) throw categoriesError;
    const catalogue: CatalogueProduct[] = (productRows ?? []).map((product) => {
      const segment = Array.isArray(product.therapeutic_segments) ? product.therapeutic_segments[0] : product.therapeutic_segments;
      return {
        id: product.id,
        brand: product.brand,
        segment_id: product.segment_id,
        segment: segment?.name ?? "",
        form_hint: product.form_hint ?? "",
        presentations: product.presentations ?? [],
      };
    });

    const transcription = input.audio
      ? await transcribeAudio(new File([new Uint8Array(input.audio.buffer)], input.audio.originalname, { type: input.audio.mimetype }), catalogue.map((product) => product.brand))
      : null;
    const text = [input.text, transcription?.text].filter(Boolean).join("\n");
    let extraction = null;
    if (input.images.length > 0) {
      const visionProvider = (process.env.VISION_PROVIDER ?? "mock").toLowerCase();
      if (visionProvider !== "mock") {
        throw new Error("La vision externe est bloquée tant que les identifiants visibles sur les images ne sont pas retirés localement.");
      }
      const visionImages: VisionImage[] = input.images.map((image) => ({
        mimeType: image.mimetype as VisionImage["mimeType"],
        base64: image.buffer.toString("base64"),
      }));
      extraction = await extractDocument(visionImages, {
        doctorSpecialty: input.doctorContext?.specialty,
        catalogueBrands: catalogue.map((product) => product.brand),
      });
    }
    const result = await processFeedback({
      text,
      source: input.source,
      catalogue,
      transcriptDurationSeconds: transcription?.durationSeconds,
      doctorContext: input.doctorContext ?? undefined,
      documentExtraction: extraction,
    });
    const { error: updateError } = await supabase
      .from("feedbacks")
      .update({
        raw_text_anonymized: result.raw_text_anonymized,
        transcript_duration_s: result.transcript_duration_s,
        product_id: result.product_id,
        product_label_ai: result.product_label_ai,
        segment_id: result.segment_id,
        product_match_score: result.product_match_score,
        review_reasons: result.review_reasons,
        doctor_specialty: result.doctor_specialty,
        objection_or_need: result.objection_or_need,
        competitor_mentioned: result.competitor_mentioned,
        sentiment: result.sentiment,
        adverse_event: result.adverse_event,
        adverse_event_excerpt: result.adverse_event_excerpt,
        confidence: result.confidence,
        needs_review: result.needs_review,
        document_extraction: result.document_extraction,
      })
      .eq("id", input.feedbackId)
      .eq("msr_id", input.msrId);
    if (updateError) throw updateError;

    const categoryIds = (categoryRows ?? [])
      .filter((category) => result.categories.includes(category.slug))
      .map((category) => ({ feedback_id: input.feedbackId, category_id: category.id }));
    if (categoryIds.length) {
      const { error } = await supabase.from("feedback_categories").insert(categoryIds);
      if (error) throw error;
    }
    if (result.adverse_event) {
      const { error } = await supabase.from("alerts").insert({
        feedback_id: input.feedbackId,
        type: "adverse_event",
        status: "open",
      });
      if (error) throw error;
    }
    const actions = await generateDecisionActions([{
      id: input.feedbackId,
      created_at: new Date().toISOString(),
      raw_text_anonymized: result.raw_text_anonymized,
      doctor_id: input.doctorContext?.id ?? null,
      categories: result.categories,
      competitor_mentioned: result.competitor_mentioned,
      adverse_event: result.adverse_event,
    }]);
    for (const action of actions) {
      const { error } = await supabase.from("decision_actions").insert({
        feedback_id: input.feedbackId,
        priority: action.priority,
        title: action.title,
        action: action.action,
      });
      if (error) throw error;
    }
    const { error: completionError } = await supabase
      .from("feedbacks")
      .update({ processing_status: "completed" })
      .eq("id", input.feedbackId);
    if (completionError) throw completionError;
  } catch (error) {
    console.error(`Traitement de l’observation ${input.feedbackId} impossible.`, error);
    const { error: updateError } = await supabase
      .from("feedbacks")
      .update({ processing_status: "error" })
      .eq("id", input.feedbackId)
      .eq("msr_id", input.msrId);
    if (updateError) console.error("Mise à jour du statut d’erreur impossible.", updateError);
  }
}

async function uploadMedia(path: string, file: Express.Multer.File) {
  const { error } = await supabase.storage.from(BUCKET).upload(path, file.buffer, {
    contentType: file.mimetype,
    upsert: false,
  });
  if (error) throw error;
}

async function getCategoriesByFeedback(feedbackIds: string[], useLabels = false) {
  const result = new Map<string, string[]>();
  if (feedbackIds.length === 0) return result;
  const { data: edges, error: edgeError } = await supabase
    .from("feedback_categories")
    .select("feedback_id, category_id")
    .in("feedback_id", feedbackIds);
  if (edgeError) throw edgeError;
  const categoryIds = [...new Set((edges ?? []).map((edge) => edge.category_id))];
  if (categoryIds.length === 0) return result;
  const { data: categories, error: categoryError } = await supabase
    .from("categories")
    .select("id, slug, label_fr")
    .in("id", categoryIds);
  if (categoryError) throw categoryError;
  const labelById = new Map((categories ?? []).map((category) => [
    category.id,
    useLabels ? category.label_fr : category.slug,
  ]));
  for (const edge of edges ?? []) {
    const label = labelById.get(edge.category_id);
    if (label) result.set(edge.feedback_id, [...(result.get(edge.feedback_id) ?? []), label]);
  }
  return result;
}

function feedbackSource(input: { audio: unknown; images: unknown[]; text: string }): FeedbackSource {
  const count = Number(Boolean(input.audio)) + Number(input.images.length > 0) + Number(Boolean(input.text.trim()));
  if (count > 1) return "mixed";
  if (input.audio) return "voice";
  if (input.images.length > 0) return "photo";
  return "text";
}

function extensionFor(mimeType: string) {
  return MIME_EXTENSIONS[mimeType as keyof typeof MIME_EXTENSIONS];
}

const MIME_EXTENSIONS = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "audio/webm": "webm",
  "audio/mp4": "m4a",
  "audio/m4a": "m4a",
  "audio/mpeg": "mp3",
} as const;

function csvCell(value: unknown) {
  let text = value === null || value === undefined ? "" : String(value);
  if (/^[\s]*[=+\-@]/u.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}
