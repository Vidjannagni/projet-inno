import { after, NextResponse } from "next/server";
import { z } from "zod";
import { fr } from "@/lib/i18n";
import {
  processFeedback,
  type FeedbackSource,
  type ProcessedFeedback,
} from "@/lib/ai/pipeline";
import type { CatalogueProduct } from "@/lib/ai/product-matcher";
import { transcribeAudio } from "@/lib/ai/transcribe";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_REQUEST_BYTES = 4_500_000;
const MAX_AUDIO_BYTES = 4 * 1024 * 1024;

type CatalogueQueryRow = Omit<CatalogueProduct, "segment"> & {
  therapeutic_segments: { name: string } | { name: string }[] | null;
};

const DoctorIdSchema = z.string().uuid();

export async function POST(request: Request) {
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > MAX_REQUEST_BYTES) {
    return NextResponse.json({ error: fr.errors.audioTooLarge }, { status: 413 });
  }

  const formData = await request.formData();
  const textEntry = formData.get("text");
  const audioEntry = formData.get("audio");
  const durationEntry = formData.get("duration_s");
  const doctorEntry = formData.get("doctor_id");
  const audio = audioEntry instanceof File ? audioEntry : null;
  const text = typeof textEntry === "string" ? textEntry : "";
  const doctorId =
    typeof doctorEntry === "string" && doctorEntry.length > 0
      ? DoctorIdSchema.safeParse(doctorEntry)
      : null;
  if (doctorEntry !== null && doctorEntry !== "" && (!doctorId || !doctorId.success)) {
    return NextResponse.json({ error: fr.errors.feedbackDoctor }, { status: 400 });
  }
  const durationSeconds =
    typeof durationEntry === "string" &&
    Number.isInteger(Number(durationEntry)) &&
    Number(durationEntry) >= 0 &&
    Number(durationEntry) <= 90
      ? Number(durationEntry)
      : null;

  if (audio && audio.size > MAX_AUDIO_BYTES) {
    return NextResponse.json({ error: fr.errors.audioTooLarge }, { status: 413 });
  }
  if (audio && !audio.type.toLowerCase().startsWith("audio/webm")) {
    return NextResponse.json({ error: fr.errors.audioUnsupported }, { status: 415 });
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: fr.errors.login }, { status: 401 });
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("id, role, region")
    .eq("id", user.id)
    .single();
  if (profileError || !profile) {
    console.error("Profil utilisateur introuvable.", profileError);
    return NextResponse.json({ error: fr.errors.generic }, { status: 500 });
  }
  if (profile.role !== "msr") {
    return NextResponse.json({ error: fr.errors.notAllowed }, { status: 403 });
  }

  const admin = createAdminClient();
  let doctorContext: { id: string; full_name: string; specialty: string; city: string | null } | null =
    null;
  if (doctorId?.success) {
    const { data: portfolioRow, error: portfolioError } = await admin
      .from("msr_doctors")
      .select("doctors!inner(id, full_name, specialty, city, is_active)")
      .eq("msr_id", user.id)
      .eq("doctor_id", doctorId.data)
      .eq("doctors.is_active", true)
      .maybeSingle();
    if (portfolioError) {
      console.error("Vérification du portefeuille médecin impossible.", portfolioError);
      return NextResponse.json({ error: fr.errors.generic }, { status: 500 });
    }
    const relatedDoctor = portfolioRow?.doctors;
    const doctor = Array.isArray(relatedDoctor) ? relatedDoctor[0] : relatedDoctor;
    if (!doctor?.id) {
      return NextResponse.json({ error: fr.errors.doctorNotInPortfolio }, { status: 403 });
    }
    doctorContext = {
      id: doctor.id,
      full_name: doctor.full_name,
      specialty: doctor.specialty,
      city: doctor.city,
    };
  }

  const source: FeedbackSource = audio ? "voice" : "text";
  const { data: feedback, error: insertError } = await admin
    .from("feedbacks")
    .insert({
      msr_id: user.id,
      source,
      raw_text_anonymized: "",
      region: profile.region ?? fr.app.unknownRegion,
      doctor_id: doctorContext?.id ?? null,
      processing_status: "pending",
    })
    .select("id")
    .single();

  if (insertError || !feedback) {
    console.error("Création du retour en attente impossible.", insertError);
    return NextResponse.json({ error: fr.errors.generic }, { status: 500 });
  }

  after(async () => {
    await processAndStoreFeedback({
      admin,
      audio,
      feedbackId: feedback.id,
      msrId: user.id,
      source,
      text,
      durationSeconds,
      doctorContext,
    });
  });

  return NextResponse.json({ feedbackId: feedback.id }, { status: 202 });
}

async function processAndStoreFeedback({
  admin,
  audio,
  feedbackId,
  msrId,
  source,
  text,
  durationSeconds,
  doctorContext,
}: {
  admin: ReturnType<typeof createAdminClient>;
  audio: File | null;
  feedbackId: string;
  msrId: string;
  source: FeedbackSource;
  text: string;
  durationSeconds: number | null;
  doctorContext: { id: string; full_name: string; specialty: string; city: string | null } | null;
}) {
  try {
    const [
      { data: productRows, error: productError },
      { data: categoryRows, error: categoryError },
    ] = await Promise.all([
      admin
        .from("products")
        .select(
          "id, brand, segment_id, form_hint, presentations, therapeutic_segments(name)",
        )
        .eq("active", true),
      admin.from("categories").select("id, slug").eq("active", true),
    ]);
    if (productError) {
      throw new Error(`Chargement des produits impossible: ${productError.message}`);
    }
    if (categoryError) {
      throw new Error(`Chargement des catégories impossible: ${categoryError.message}`);
    }

    const catalogue: CatalogueProduct[] = (
      (productRows ?? []) as CatalogueQueryRow[]
    ).map((product) => {
      const segment = Array.isArray(product.therapeutic_segments)
        ? product.therapeutic_segments[0]
        : product.therapeutic_segments;
      return {
        id: product.id,
        brand: product.brand,
        segment_id: product.segment_id,
        segment: segment?.name ?? "",
        form_hint: product.form_hint,
        presentations: product.presentations,
      };
    });
    const transcription = audio
      ? await transcribeAudio(
          audio,
          catalogue.map((product) => product.brand),
        )
      : null;
    const result = await processFeedback({
      text: transcription?.text ?? text,
      source,
      catalogue,
      transcriptDurationSeconds:
        transcription?.durationSeconds ?? durationSeconds,
      doctorContext: doctorContext ?? undefined,
    });

    const { error: updateError } = await admin
      .from("feedbacks")
      .update(feedbackColumns(result))
      .eq("id", feedbackId)
      .eq("msr_id", msrId);
    if (updateError) {
      throw new Error(`Mise à jour du retour impossible: ${updateError.message}`);
    }

    const categoryIds = (categoryRows ?? [])
      .filter((category) => result.categories.includes(category.slug))
      .map((category) => ({ feedback_id: feedbackId, category_id: category.id }));
    if (categoryIds.length > 0) {
      const { error } = await admin.from("feedback_categories").insert(categoryIds);
      if (error) {
        throw new Error(`Enregistrement des catégories impossible: ${error.message}`);
      }
    }

    if (result.adverse_event) {
      const { error } = await admin.from("alerts").insert({
        feedback_id: feedbackId,
        type: "adverse_event",
        status: "open",
      });
      if (error) {
        throw new Error(`Création de l’alerte pharmacovigilance impossible: ${error.message}`);
      }
    }

    const { error: completionError } = await admin
      .from("feedbacks")
      .update({ processing_status: "completed" })
      .eq("id", feedbackId)
      .eq("msr_id", msrId);
    if (completionError) {
      throw new Error(`Finalisation du retour impossible: ${completionError.message}`);
    }
  } catch (error) {
    console.error(`Traitement du retour ${feedbackId} impossible.`, error);
    const { error: alertCleanupError } = await admin
      .from("alerts")
      .delete()
      .eq("feedback_id", feedbackId);
    if (alertCleanupError) {
      console.error(`Nettoyage de l’alerte ${feedbackId} impossible.`, alertCleanupError);
    }
    const { error: categoryCleanupError } = await admin
      .from("feedback_categories")
      .delete()
      .eq("feedback_id", feedbackId);
    if (categoryCleanupError) {
      console.error(`Nettoyage des catégories ${feedbackId} impossible.`, categoryCleanupError);
    }
    const { error: statusError } = await admin
      .from("feedbacks")
      .update({ processing_status: "error" })
      .eq("id", feedbackId)
      .eq("msr_id", msrId);
    if (statusError) {
      console.error(`Mise à jour du statut du retour ${feedbackId} impossible.`, statusError);
    }
  }
}

function feedbackColumns(result: ProcessedFeedback) {
  return {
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
  };
}
