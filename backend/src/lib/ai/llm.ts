import { z } from "zod";

type Provider = "mock" | "deepseek" | "mistral" | "anthropic";

const OPENAI_COMPATIBLE_BASES: Record<Exclude<Provider, "mock" | "anthropic">, string> = {
  deepseek: "https://api.deepseek.com",
  mistral: "https://api.mistral.ai/v1",
};

export async function completeJson<T>(
  prompt: string,
  schema: z.ZodType<T>,
): Promise<T> {
  const provider = getProvider();
  let currentPrompt = `${prompt}\n\nJSON Schema obligatoire:\n${JSON.stringify(
    z.toJSONSchema(schema),
  )}\nRéponds uniquement par un objet JSON valide, sans balise Markdown.`;
  const isInsightsRequest = prompt.includes("<tache>synthese</tache>");
  let lastError: unknown;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const raw =
      provider === "mock"
        ? mockCompletion(currentPrompt)
        : await requestProvider(provider, currentPrompt, isInsightsRequest);
    try {
      const parsed: unknown = JSON.parse(raw);
      return schema.parse(parsed);
    } catch (error) {
      lastError = error;
      if (attempt === 0) {
        currentPrompt = `${currentPrompt}\n\nLa réponse précédente était invalide: ${error instanceof Error ? error.message : "JSON invalide"}. Corrige-la et réponds uniquement avec le JSON demandé.`;
      }
    }
  }

  throw new Error("Le fournisseur IA a renvoyé un JSON invalide après une nouvelle tentative.", {
    cause: lastError,
  });
}

function getProvider(): Provider {
  const provider = (process.env.LLM_PROVIDER ?? "mock").toLowerCase();
  if (provider === "mock" || provider === "deepseek" || provider === "mistral" || provider === "anthropic") {
    return provider;
  }
  throw new Error(`LLM_PROVIDER non pris en charge : ${provider}.`);
}

async function requestProvider(
  provider: Exclude<Provider, "mock">,
  prompt: string,
  isInsightsRequest: boolean,
) {
  const key = process.env.LLM_API_KEY;
  if (!key) throw new Error("LLM_API_KEY doit être défini pour le fournisseur IA sélectionné.");

  if (provider === "anthropic") {
    const baseUrl = (process.env.LLM_BASE_URL ?? "https://api.anthropic.com/v1").replace(/\/+$/, "");
    const response = await fetch(`${baseUrl}/messages`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": key,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model:
          process.env.LLM_MODEL ??
          (isInsightsRequest ? "claude-sonnet-4-5" : "claude-3-5-haiku-latest"),
        max_tokens: 2048,
        messages: [{ role: "user", content: prompt }],
      }),
      signal: AbortSignal.timeout(25_000),
    });
    if (!response.ok) throw new Error(`Anthropic a répondu avec le statut ${response.status}.`);
    const data: unknown = await response.json();
    return extractAnthropicContent(data);
  }

  const baseUrl = (
    process.env.LLM_BASE_URL ?? OPENAI_COMPATIBLE_BASES[provider]
  ).replace(/\/+$/, "");
  const model =
    process.env.LLM_MODEL ??
    (provider === "deepseek" ? "deepseek-chat" : "mistral-small-latest");
  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${key}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model,
      messages: [{ role: "user", content: prompt }],
      response_format: { type: "json_object" },
      temperature: 0,
    }),
    signal: AbortSignal.timeout(25_000),
  });
  if (!response.ok) throw new Error(`${provider} a répondu avec le statut ${response.status}.`);
  const data: unknown = await response.json();
  return extractOpenAiContent(data);
}

function extractOpenAiContent(data: unknown) {
  if (!data || typeof data !== "object") throw new Error("Réponse LLM mal formée.");
  const choices = (data as { choices?: { message?: { content?: unknown } }[] }).choices;
  const content = choices?.[0]?.message?.content;
  if (typeof content !== "string") throw new Error("Réponse LLM sans contenu JSON.");
  return content;
}

function extractAnthropicContent(data: unknown) {
  if (!data || typeof data !== "object") throw new Error("Réponse Anthropic mal formée.");
  const content = (data as { content?: { type?: string; text?: string }[] }).content;
  const text = content?.filter((block) => block.type === "text").map((block) => block.text ?? "").join("");
  if (!text) throw new Error("Réponse Anthropic sans contenu JSON.");
  return text;
}

function mockCompletion(prompt: string) {
  if (prompt.includes("<tache>action</tache>")) {
    const observation = extractTag(prompt, "observation");
    const parsed: { texte?: string; concurrent?: string | null } = JSON.parse(observation);
    if (/formation/iu.test(parsed.texte ?? "")) {
      return JSON.stringify({
        title: "Évaluer le signal de formation concurrent",
        action: "Préparer un échange de suivi sur le besoin de formation exprimé et consigner les retours du portefeuille.",
      });
    }
    return JSON.stringify({
      title: "Examiner le signal terrain",
      action: "Vérifier cette observation avec les retours associés avant de définir une réponse marketing.",
    });
  }
  if (prompt.includes("<tache>synthese</tache>")) {
    return JSON.stringify(mockInsights(prompt));
  }
  return JSON.stringify(mockStructure(prompt));
}

function mockStructure(prompt: string) {
  const text = extractTag(prompt, "retour");
  const candidates = parseCandidates(prompt);
  const lowered = text.toLocaleLowerCase("fr");
  const categories: string[] = [];
  const categoryKeywords: Record<string, string[]> = {
    prix: ["prix", "tarif", "coût", "cher", "coûteux", "élevé", "moins cher"],
    efficacite: ["efficacité", "efficace", "amélioration", "résultats", "symptômes", "soulagement"],
    tolerance_securite: [
      "allerg", "nausée", "vomissement", "vertige", "éruption", "hospitalis",
      "intolérance", "démangeaison", "gêne respiratoire", "œdème", "malaise",
      "effet indésirable",
    ],
    concurrence: ["concurrent", "comparaison", "alternative", "concurrence", "compare", "à la place de"],
    demande_information: ["demande", "souhaite", "voudrait", "question", "brochure", "fiche", "documentation"],
    disponibilite_logistique: ["stock", "disponible", "rupture", "pharmacie", "livraison", "commande", "grossiste"],
  };
  for (const [category, keywords] of Object.entries(categoryKeywords)) {
    if (keywords.some((keyword) => lowered.includes(keyword))) categories.push(category);
  }
  if (categories.length === 0) categories.push("autre");

  const event = /allerg|naus|vomiss|vertig|éruption|rash|hospitalis|intolér|démange|œdèm|oedèm|dyspn|gêne respiratoire|convulsion|malaise|effet indésirable|effet secondaire/i.test(text);
  const negative = /frein|insuffisant|rupture|cher|élevé|supérieur|retard|négatif|indésirable/i.test(lowered);
  const mixed = /mais|toutefois|cependant|demande|souhaite|voudrait|compare|comparaison|concurrent|alternative|hésite/i.test(lowered);
  const sentiment = event || (negative && !mixed) ? "négatif" : mixed ? "mitigé" : "positif";

  const mentioned = candidates.find(({ brand }) =>
    normalizeForMock(text).includes(normalizeForMock(brand)),
  );
  const product =
    mentioned?.brand ??
    (candidates[0]?.score >= 0.88 ? candidates[0].brand : null);
  const specialty = [
    "cardiologie", "pneumologie", "dermatologie", "gastro-entérologie",
    "gynécologie", "ophtalmologie", "pédiatrie", "rhumatologie",
    "allergologie", "ORL", "endocrinologie",
  ].find((candidate) => lowered.includes(candidate.toLocaleLowerCase("fr"))) ?? null;
  const competitorMatch = text.match(/\b(?:concurrent\w*|alternative)\s+(?:le\s+)?([\p{Lu}][\p{L}\p{M}-]{3,})/u);
  const excerpt = event
    ? text.split(/(?<=[.!?])\s+/u).find((sentence) => /allerg|naus|vomiss|vertig|éruption|rash|hospitalis|intolér|démange|œdèm|oedèm|dyspn|gêne respiratoire|convulsion|malaise|effet indésirable|effet secondaire/i.test(sentence)) ?? text
    : null;
  return {
    product,
    doctor_specialty: specialty,
    objection_or_need: text.slice(0, 180) || null,
    competitor_mentioned: competitorMatch?.[1] ?? null,
    sentiment,
    categories,
    adverse_event: event,
    adverse_event_excerpt: excerpt,
    confidence: 0.86,
  };
}

function mockInsights(prompt: string) {
  let feedbacks: { sentiment?: string; competitor_mentioned?: string | null; objection_or_need?: string | null; text?: string }[] = [];
  try {
    feedbacks = JSON.parse(extractTag(prompt, "retours"));
  } catch {
    feedbacks = [];
  }
  const competitors = [...new Set(feedbacks.map((row) => row.competitor_mentioned).filter((value): value is string => Boolean(value)))];
  const negatives = feedbacks.filter((row) => row.sentiment === "négatif").length;
  return {
    summary: `${feedbacks.length} retours anonymisés analysés. ${negatives} retours expriment un sentiment négatif.`,
    top_objections: feedbacks.map((row) => row.objection_or_need ?? row.text ?? "").filter(Boolean).slice(0, 3),
    needs: [],
    competitors_cited: competitors,
    sentiment_trend: `Sentiments négatifs : ${negatives} sur ${feedbacks.length}.`,
  };
}

function parseCandidates(prompt: string) {
  try {
    return JSON.parse(extractTag(prompt, "candidats")) as { brand: string; score: number }[];
  } catch {
    return [];
  }
}

function extractTag(prompt: string, tag: string) {
  const match = prompt.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`));
  return match?.[1]?.trim() ?? "";
}

function normalizeForMock(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}
