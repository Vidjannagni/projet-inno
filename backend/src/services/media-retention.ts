import { supabase } from "../lib/supabase.js";

const retentionDays = Number(process.env.MEDIA_RETENTION_DAYS ?? 30);
const bucket = process.env.MEDIA_BUCKET ?? "feedback-media";
const PAGE_SIZE = 500;

if (!Number.isInteger(retentionDays) || retentionDays < 1) {
  throw new Error("MEDIA_RETENTION_DAYS doit être un entier positif.");
}

export async function removeExpiredMedia(now = new Date()) {
  const cutoff = new Date(now.getTime() - retentionDays * 86_400_000).toISOString();
  let offset = 0;
  while (true) {
    const { data: expired, error: queryError } = await supabase
      .from("feedbacks")
      .select("id, document_image_paths, audio_path")
      .lt("created_at", cutoff)
      .order("id")
      .range(offset, offset + PAGE_SIZE - 1);

    if (queryError) throw new Error(`Recherche des médias expirés impossible: ${queryError.message}`);
    const page = expired ?? [];
    for (const feedback of page) {
      const paths = [...(feedback.document_image_paths ?? [])];
      if (feedback.audio_path) paths.push(feedback.audio_path);
      if (paths.length > 0) {
        const { error: removeError } = await supabase.storage.from(bucket).remove(paths);
        if (removeError) throw new Error(`Suppression des médias expirés impossible: ${removeError.message}`);
      }

      const { error: updateError } = await supabase
        .from("feedbacks")
        .update({ document_image_paths: [], audio_path: null })
        .eq("id", feedback.id);
      if (updateError) throw new Error(`Effacement des références médias impossible: ${updateError.message}`);
    }
    if (page.length < PAGE_SIZE) break;
    offset += page.length;
  }
}

export function startMediaRetentionJob() {
  const run = () => {
    void removeExpiredMedia().catch((error: unknown) => {
      console.error("La tâche de rétention média a échoué.", error);
    });
  };
  run();
  setInterval(run, 24 * 60 * 60 * 1000);
}
