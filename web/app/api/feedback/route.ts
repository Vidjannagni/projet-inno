import { after, NextResponse } from "next/server";
import { fr } from "@/lib/i18n";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const maxDuration = 300;
const MAX_REQUEST_BYTES = 26 * 1024 * 1024;

type ProcessedFeedback = {
  source: "voice" | "text";
  raw_text_anonymized: string;
  transcript_duration_s: number | null;
  product_id: string | null;
  product_label_ai: string | null;
  doctor_specialty: string | null;
  objection_or_need: string | null;
  competitor_mentioned: string | null;
  sentiment: "positif" | "mitigé" | "négatif";
  categories: string[];
  adverse_event: boolean;
  adverse_event_excerpt: string | null;
  confidence: number;
  needs_review: boolean;
};

export async function POST(request: Request) {
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > MAX_REQUEST_BYTES) {
    return NextResponse.json({ error: fr.errors.audioTooLarge }, { status: 413 });
  }

  const formData = await request.formData();
  const text = formData.get("text");
  const audioEntry = formData.get("audio");
  const audio = audioEntry instanceof File ? audioEntry : null;
  const hasText = typeof text === "string" && text.trim().length > 0;
  const hasAudio = audio !== null && audio.size > 0;

  if (hasText === hasAudio) {
    return NextResponse.json({ error: fr.errors.empty }, { status: 422 });
  }
  if (hasAudio && audio.size > 25 * 1024 * 1024) {
    return NextResponse.json({ error: fr.errors.audioTooLarge }, { status: 413 });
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
  const source = hasAudio ? "voice" : "text";
  const { data: feedback, error: insertError } = await admin
    .from("feedbacks")
    .insert({
      msr_id: user.id,
      source,
      raw_text_anonymized: "",
      region: profile.region ?? fr.app.unknownRegion,
      processing_status: "processing",
    })
    .select("id")
    .single();

  if (insertError || !feedback) {
    console.error("Création du retour en traitement impossible.", insertError);
    return NextResponse.json({ error: fr.errors.generic }, { status: 500 });
  }

  after(async () => {
    await processAndStoreFeedback({
      admin,
      audio: hasAudio ? audio : null,
      feedbackId: feedback.id,
      msrId: user.id,
      region: profile.region ?? fr.app.unknownRegion,
      text: hasText ? text : null,
    });
  });

  return NextResponse.json({ feedbackId: feedback.id }, { status: 202 });
}

async function processAndStoreFeedback({
  admin,
  audio,
  feedbackId,
  msrId,
  region,
  text,
}: {
  admin: ReturnType<typeof createAdminClient>;
  audio: File | null;
  feedbackId: string;
  msrId: string;
  region: string;
  text: FormDataEntryValue | null;
}) {
  try {
    const [
      { data: products, error: productError },
      { data: categories, error: categoryError },
    ] = await Promise.all([
      admin.from("products").select("id, name").eq("active", true),
      admin.from("categories").select("id, slug").eq("active", true),
    ]);
    if (productError) {
      throw new Error(`Chargement des produits impossible: ${productError.message}`);
    }
    if (categoryError) {
      throw new Error(`Chargement des catégories impossible: ${categoryError.message}`);
    }

    const serviceUrl = process.env.AI_SERVICE_URL;
    if (!serviceUrl) throw new Error("AI_SERVICE_URL doit être défini.");

    const aiForm = new FormData();
    aiForm.set("msr_id", msrId);
    aiForm.set("region", region);
    aiForm.set("products", JSON.stringify(products ?? []));
    if (audio) {
      aiForm.set("audio", audio, audio.name);
    } else if (typeof text === "string") {
      aiForm.set("text", text);
    } else {
      throw new Error("Aucun contenu de retour n’a été reçu.");
    }

    const aiResponse = await fetch(`${serviceUrl.replace(/\/$/, "")}/process`, {
      method: "POST",
      body: aiForm,
      signal: AbortSignal.timeout(240_000),
    });
    if (!aiResponse.ok) {
      const details = await aiResponse.text();
      throw new Error(`Traitement IA refusé (${aiResponse.status}): ${details}`);
    }
    const result = (await aiResponse.json()) as ProcessedFeedback;

    const categoryIds = (categories ?? [])
      .filter((category) => result.categories.includes(category.slug))
      .map((category) => ({
        feedback_id: feedbackId,
        category_id: category.id,
      }));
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

    const { error: updateError } = await admin
      .from("feedbacks")
      .update({
        raw_text_anonymized: result.raw_text_anonymized,
        transcript_duration_s: result.transcript_duration_s,
        product_id: result.product_id,
        product_label_ai: result.product_label_ai,
        doctor_specialty: result.doctor_specialty,
        objection_or_need: result.objection_or_need,
        competitor_mentioned: result.competitor_mentioned,
        sentiment: result.sentiment,
        adverse_event: result.adverse_event,
        adverse_event_excerpt: result.adverse_event_excerpt,
        confidence: result.confidence,
        needs_review: result.needs_review,
        processing_status: "completed",
      })
      .eq("id", feedbackId)
      .eq("msr_id", msrId);
    if (updateError) {
      throw new Error(`Mise à jour du retour impossible: ${updateError.message}`);
    }
  } catch (error) {
    console.error(`Traitement du retour ${feedbackId} impossible.`, error);
    const { error: alertCleanupError } = await admin
      .from("alerts")
      .delete()
      .eq("feedback_id", feedbackId);
    if (alertCleanupError) {
      console.error(`Nettoyage de l’alerte du retour ${feedbackId} impossible.`, alertCleanupError);
    }
    const { error: categoryCleanupError } = await admin
      .from("feedback_categories")
      .delete()
      .eq("feedback_id", feedbackId);
    if (categoryCleanupError) {
      console.error(`Nettoyage des catégories du retour ${feedbackId} impossible.`, categoryCleanupError);
    }
    const { error: statusError } = await admin
      .from("feedbacks")
      .update({ processing_status: "failed" })
      .eq("id", feedbackId)
      .eq("msr_id", msrId);
    if (statusError) {
      console.error(`Mise à jour du statut du retour ${feedbackId} impossible.`, statusError);
    }
  }
}
