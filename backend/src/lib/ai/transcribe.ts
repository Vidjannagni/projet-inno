export type SttResult = {
  text: string;
  durationSeconds: number | null;
};

export async function transcribeAudio(
  audio: Blob,
  catalogueBrands: string[],
): Promise<SttResult> {
  const provider = process.env.STT_PROVIDER ?? "mock";
  if (provider === "mock") {
    const mockTranscript = process.env.STT_MOCK_TRANSCRIPT?.trim();
    if (mockTranscript) return { text: mockTranscript, durationSeconds: null };
    const exampleBrand = catalogueBrands[0];
    return {
      text: exampleBrand
        ? `Le médecin apprécie ${exampleBrand} et rapporte une amélioration satisfaisante.`
        : "Le médecin rapporte un retour favorable sur le traitement.",
      durationSeconds: null,
    };
  }
  if (provider !== "groq" && provider !== "openai") {
    throw new Error(`STT_PROVIDER non pris en charge : ${provider}.`);
  }

  const apiKey = process.env.STT_API_KEY;
  if (!apiKey) throw new Error("STT_API_KEY doit être défini pour la transcription.");
  const endpoint =
    provider === "groq"
      ? "https://api.groq.com/openai/v1/audio/transcriptions"
      : "https://api.openai.com/v1/audio/transcriptions";
  const model = provider === "groq" ? "whisper-large-v3-turbo" : "whisper-1";
  const formData = new FormData();
  formData.set("file", audio, audio instanceof File ? audio.name : "retour.webm");
  formData.set("model", model);
  formData.set("language", "fr");
  formData.set("response_format", "json");
  if (catalogueBrands.length > 0) {
    formData.set(
      "prompt",
      `Noms de marques présents dans le catalogue : ${catalogueBrands.join(", ")}.`,
    );
  }

  const response = await fetch(endpoint, {
    method: "POST",
    headers: { authorization: `Bearer ${apiKey}` },
    body: formData,
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) {
    throw new Error(`Le service de transcription a répondu avec le statut ${response.status}.`);
  }
  const payload: unknown = await response.json();
  if (
    !payload ||
    typeof payload !== "object" ||
    typeof (payload as { text?: unknown }).text !== "string"
  ) {
    throw new Error("La réponse du service de transcription est invalide.");
  }
  return {
    text: (payload as { text: string }).text,
    durationSeconds: null,
  };
}
