import { z } from "zod";
import { anonymizeText } from "./anonymize";

const DocumentTypeSchema = z.enum([
  "posologie",
  "notice",
  "brochure",
  "ordonnance",
  "autre",
  "illisible",
]);

export const VisionExtractionSchema = z
  .object({
    document_type: DocumentTypeSchema,
    product_name: z.string().nullable(),
    active_ingredient: z.string().nullable(),
    dosage_forms_and_strengths: z.array(z.string()),
    indications: z.array(z.string()),
    contraindications_warnings: z.array(z.string()),
    posology_summary: z.string().nullable(),
    manufacturer: z.string().nullable(),
    key_claims: z.array(z.string()).max(5),
    is_competitor_product: z.boolean().nullable(),
    language: z.string().nullable(),
    legibility: z.number().min(0).max(1),
    extracted_text_excerpt: z.string().nullable(),
  })
  .strict();

export type VisionExtraction = z.infer<typeof VisionExtractionSchema>;
export type VisionImage = {
  mimeType: "image/jpeg" | "image/png" | "image/webp";
  base64: string;
};
export type VisionContext = {
  doctorSpecialty?: string;
  catalogueBrands: string[];
};

type VisionProvider = "mock" | "anthropic" | "openai" | "mistral" | "gemini";

const VISION_PROMPT = `Analyse le ou les documents pharmaceutiques en français. Ignore et omets systématiquement toute identité de patient (nom, date de naissance, numéro, coordonnées, identifiant), tampon personnel ou donnée personnelle. Ne transcris jamais les noms de patients. N'invente aucune information et n'émets pas de conseil médical.
Le document peut être une notice, fiche de posologie, brochure, ordonnance, document concurrent ou illisible. La spécialité médicale connue peut aider à comprendre le contexte mais ne doit pas servir à deviner le contenu.
Retourne uniquement un JSON strict selon le schéma fourni. Extrait seulement les champs utiles au retour terrain : type, produit, principe actif, formes et dosages, indications, contre-indications/avertissements, résumé de posologie, fabricant, maximum 5 allégations, caractère concurrent, langue, lisibilité de 0 à 1 et court extrait sans données patient. Si une valeur manque, utilise null ou une liste vide.`;

const OPENAI_COMPATIBLE_BASES = {
  openai: "https://api.openai.com/v1",
  mistral: "https://api.mistral.ai/v1",
} as const;

const MOCK_FIXTURES: Record<string, VisionExtraction> = {
  posology: {
    document_type: "posologie",
    product_name: "ATARAX",
    active_ingredient: "hydroxyzine",
    dosage_forms_and_strengths: ["comprimé 25 mg"],
    indications: ["document de posologie fourni au médecin"],
    contraindications_warnings: [],
    posology_summary: "La brochure présente les formes et dosages disponibles.",
    manufacturer: "Sothema",
    key_claims: ["Présentation des formes et dosages"],
    is_competitor_product: false,
    language: "français",
    legibility: 0.94,
    extracted_text_excerpt: "ATARAX, comprimé 25 mg. Brochure de posologie.",
  },
  competitor: {
    document_type: "brochure",
    product_name: "EXEMPLEX",
    active_ingredient: "molécule fictive",
    dosage_forms_and_strengths: ["gélule 10 mg"],
    indications: ["document fictif de démonstration"],
    contraindications_warnings: [],
    posology_summary: "Le document décrit une prise quotidienne.",
    manufacturer: "Laboratoire Exemple",
    key_claims: ["Allégation fictive de démonstration"],
    is_competitor_product: true,
    language: "français",
    legibility: 0.91,
    extracted_text_excerpt: "EXEMPLEX, document concurrent fictif.",
  },
  unreadable: {
    document_type: "illisible",
    product_name: null,
    active_ingredient: null,
    dosage_forms_and_strengths: [],
    indications: [],
    contraindications_warnings: [],
    posology_summary: null,
    manufacturer: null,
    key_claims: [],
    is_competitor_product: null,
    language: null,
    legibility: 0.15,
    extracted_text_excerpt: null,
  },
};

export async function extractDocument(
  images: VisionImage[],
  context: VisionContext,
): Promise<VisionExtraction> {
  if (images.length < 1 || images.length > 3) {
    throw new Error("Une extraction vision requiert entre une et trois images.");
  }
  const provider = getVisionProvider();
  const prompt = `${VISION_PROMPT}
Spécialité du médecin sélectionné : ${context.doctorSpecialty ?? "non renseignée"}.
Marques du catalogue Sothema : ${JSON.stringify(context.catalogueBrands)}.
JSON Schema strict obligatoire : ${JSON.stringify(z.toJSONSchema(VisionExtractionSchema))}`;

  let currentPrompt = prompt;
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const raw = provider === "mock"
      ? JSON.stringify(mockVisionResult())
      : await requestVisionProvider(provider, currentPrompt, images);
    try {
      return VisionExtractionSchema.parse(JSON.parse(raw) as unknown);
    } catch (error) {
      lastError = error;
      if (attempt === 0) {
        currentPrompt += `\nLa réponse précédente était invalide (${error instanceof Error ? error.message : "JSON invalide"}). Corrige le JSON strict et réessaie.`;
      }
    }
  }
  throw new Error("Le fournisseur vision a renvoyé un JSON invalide après une nouvelle tentative.", {
    cause: lastError,
  });
}

export function sanitizeVisionExtraction(
  extraction: VisionExtraction,
  catalogueBrands: string[],
  protectedPeople: string[] = [],
): VisionExtraction {
  const sanitize = (value: string | null) =>
    value === null ? null : anonymizeText(value, catalogueBrands, protectedPeople);
  return {
    ...extraction,
    product_name: sanitize(extraction.product_name),
    active_ingredient: sanitize(extraction.active_ingredient),
    dosage_forms_and_strengths: extraction.dosage_forms_and_strengths.map((value) =>
      anonymizeText(value, catalogueBrands, protectedPeople),
    ),
    indications: extraction.indications.map((value) =>
      anonymizeText(value, catalogueBrands, protectedPeople),
    ),
    contraindications_warnings: extraction.contraindications_warnings.map((value) =>
      anonymizeText(value, catalogueBrands, protectedPeople),
    ),
    posology_summary: sanitize(extraction.posology_summary),
    manufacturer: sanitize(extraction.manufacturer),
    key_claims: extraction.key_claims.map((value) =>
      anonymizeText(value, catalogueBrands, protectedPeople),
    ),
    language: sanitize(extraction.language),
    extracted_text_excerpt: sanitize(extraction.extracted_text_excerpt),
  };
}

export function summarizeDocumentExtraction(extraction: VisionExtraction) {
  return [
    `Document : ${extraction.document_type}`,
    extraction.product_name ? `Produit : ${extraction.product_name}` : null,
    extraction.active_ingredient ? `Principe actif : ${extraction.active_ingredient}` : null,
    extraction.dosage_forms_and_strengths.length
      ? `Formes et dosages : ${extraction.dosage_forms_and_strengths.join(", ")}`
      : null,
    extraction.indications.length ? `Indications : ${extraction.indications.join("; ")}` : null,
    extraction.contraindications_warnings.length
      ? `Avertissements : ${extraction.contraindications_warnings.join("; ")}`
      : null,
    extraction.posology_summary ? `Posologie : ${extraction.posology_summary}` : null,
    extraction.manufacturer ? `Fabricant : ${extraction.manufacturer}` : null,
    extraction.key_claims.length ? `Allégations : ${extraction.key_claims.join("; ")}` : null,
    extraction.extracted_text_excerpt
      ? `Extrait : ${extraction.extracted_text_excerpt}`
      : null,
  ].filter((line): line is string => Boolean(line)).join("\n");
}

export function mockVisionResult(fixture = process.env.VISION_MOCK_FIXTURE ?? "posology") {
  return MOCK_FIXTURES[fixture] ?? MOCK_FIXTURES.posology;
}

function getVisionProvider(): VisionProvider {
  const provider = (process.env.VISION_PROVIDER ?? "mock").toLowerCase();
  if (
    provider === "mock" ||
    provider === "anthropic" ||
    provider === "openai" ||
    provider === "mistral" ||
    provider === "gemini"
  ) {
    return provider;
  }
  throw new Error(`VISION_PROVIDER non pris en charge : ${provider}.`);
}

async function requestVisionProvider(
  provider: Exclude<VisionProvider, "mock">,
  prompt: string,
  images: VisionImage[],
) {
  const key = process.env.VISION_API_KEY;
  if (!key) throw new Error("VISION_API_KEY doit être défini pour le fournisseur vision sélectionné.");
  if (provider === "anthropic") {
    const baseUrl = (process.env.VISION_BASE_URL ?? "https://api.anthropic.com/v1").replace(/\/+$/, "");
    const response = await fetch(`${baseUrl}/messages`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": key,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: process.env.VISION_MODEL ?? "claude-3-5-haiku-latest",
        max_tokens: 1800,
        messages: [{
          role: "user",
          content: [
            ...images.map((image) => ({
              type: "image",
              source: { type: "base64", media_type: image.mimeType, data: image.base64 },
            })),
            { type: "text", text: prompt },
          ],
        }],
      }),
      signal: AbortSignal.timeout(25_000),
    });
    if (!response.ok) throw new Error(`Anthropic Vision a répondu avec le statut ${response.status}.`);
    return extractAnthropicText(await response.json() as unknown);
  }
  if (provider === "gemini") {
    const baseUrl = (process.env.VISION_BASE_URL ?? "https://generativelanguage.googleapis.com/v1beta").replace(/\/+$/, "");
    const model = process.env.VISION_MODEL ?? "gemini-2.0-flash";
    const response = await fetch(`${baseUrl}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        contents: [{
          parts: [
            ...images.map((image) => ({
              inline_data: { mime_type: image.mimeType, data: image.base64 },
            })),
            { text: prompt },
          ],
        }],
        generationConfig: { responseMimeType: "application/json", temperature: 0 },
      }),
      signal: AbortSignal.timeout(25_000),
    });
    if (!response.ok) throw new Error(`Gemini Vision a répondu avec le statut ${response.status}.`);
    return extractGeminiText(await response.json() as unknown);
  }

  const baseUrl = (
    process.env.VISION_BASE_URL ?? OPENAI_COMPATIBLE_BASES[provider]
  ).replace(/\/+$/, "");
  const model = process.env.VISION_MODEL ??
    (provider === "openai" ? "gpt-4o-mini" : "pixtral-12b-2409");
  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${key}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model,
      messages: [{
        role: "user",
        content: [
          { type: "text", text: prompt },
          ...images.map((image) => ({
            type: "image_url",
            image_url: { url: `data:${image.mimeType};base64,${image.base64}` },
          })),
        ],
      }],
      response_format: { type: "json_object" },
      temperature: 0,
    }),
    signal: AbortSignal.timeout(25_000),
  });
  if (!response.ok) throw new Error(`${provider} Vision a répondu avec le statut ${response.status}.`);
  return extractOpenAiText(await response.json() as unknown);
}

function extractOpenAiText(data: unknown) {
  if (!data || typeof data !== "object") throw new Error("Réponse vision mal formée.");
  const choices = (data as { choices?: { message?: { content?: unknown } }[] }).choices;
  const content = choices?.[0]?.message?.content;
  if (typeof content !== "string") throw new Error("Réponse vision sans contenu JSON.");
  return content;
}

function extractAnthropicText(data: unknown) {
  if (!data || typeof data !== "object") throw new Error("Réponse Anthropic Vision mal formée.");
  const blocks = (data as { content?: { type?: string; text?: string }[] }).content;
  const text = blocks?.filter((block) => block.type === "text").map((block) => block.text ?? "").join("");
  if (!text) throw new Error("Réponse Anthropic Vision sans contenu JSON.");
  return text;
}

function extractGeminiText(data: unknown) {
  if (!data || typeof data !== "object") throw new Error("Réponse Gemini mal formée.");
  const parts = (data as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  }).candidates?.[0]?.content?.parts;
  const text = parts?.map((part) => part.text ?? "").join("");
  if (!text) throw new Error("Réponse Gemini sans contenu JSON.");
  return text;
}
