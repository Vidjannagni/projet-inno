import { z } from "zod";
import { fr } from "@/lib/i18n";
import { anonymizeText } from "./anonymize";
import { detectAdverseEvent, findAdverseEventExcerpt } from "./adverse-events";
import { completeJson } from "./llm";
import {
  matchProductCandidates,
  type CatalogueProduct,
  type ProductCandidate,
} from "./product-matcher";

export const CATEGORY_SLUGS = [
  "prix",
  "efficacite",
  "tolerance_securite",
  "concurrence",
  "demande_information",
  "disponibilite_logistique",
  "autre",
] as const;

export const StructureSchema = z
  .object({
    product: z.string().nullable(),
    doctor_specialty: z.string().nullable(),
    objection_or_need: z.string().nullable(),
    competitor_mentioned: z.string().nullable(),
    sentiment: z.enum(["positif", "mitigé", "négatif"]),
    categories: z.array(z.enum(CATEGORY_SLUGS)),
    adverse_event: z.boolean(),
    adverse_event_excerpt: z.string().nullable(),
    confidence: z.number().min(0).max(1),
  })
  .strict();

export const InsightsSchema = z
  .object({
    summary: z.string(),
    top_objections: z.array(z.string()),
    needs: z.array(z.string()),
    competitors_cited: z.array(z.string()),
    sentiment_trend: z.string(),
  })
  .strict();

export const ReviewReasonSchema = z.enum([
  "low_confidence",
  "product_unmatched",
  "product_ambiguous",
  "no_category",
]);

export type ReviewReason = z.infer<typeof ReviewReasonSchema>;
export type FeedbackSource = "voice" | "text";

export type ProcessedFeedback = {
  source: FeedbackSource;
  raw_text_anonymized: string;
  transcript_duration_s: number | null;
  product_id: string | null;
  product_label_ai: string | null;
  segment_id: string | null;
  product_match_score: number | null;
  doctor_specialty: string | null;
  objection_or_need: string | null;
  competitor_mentioned: string | null;
  sentiment: z.infer<typeof StructureSchema>["sentiment"];
  categories: string[];
  adverse_event: boolean;
  adverse_event_excerpt: string | null;
  confidence: number;
  needs_review: boolean;
  review_reasons: ReviewReason[];
};

export async function processFeedback(input: {
  text: string;
  source: FeedbackSource;
  catalogue: CatalogueProduct[];
  transcriptDurationSeconds?: number | null;
  reviewConfidenceThreshold?: number;
  productMatchThreshold?: number;
  doctorContext?: {
    full_name: string;
    specialty: string;
    city: string | null;
  };
}): Promise<ProcessedFeedback> {
  const catalogueBrands = input.catalogue.map((product) => product.brand);
  const anonymizedText = anonymizeText(
    input.text,
    catalogueBrands,
    input.doctorContext ? [input.doctorContext.full_name] : [],
  );
  const matching = matchProductCandidates(anonymizedText, input.catalogue);
  const candidates = matching.plausibleCandidates;
  const structured = await completeJson(
    buildStructurePrompt(anonymizedText, candidates, input.doctorContext),
    StructureSchema,
  );
  const selectedProduct =
    structured.product &&
    candidates.find((candidate) => candidate.brand === structured.product);
  const uniqueProduct =
    selectedProduct && !matching.ambiguous ? selectedProduct : null;
  const confidenceThreshold =
    input.reviewConfidenceThreshold ??
    readThreshold(process.env.REVIEW_CONFIDENCE_THRESHOLD, 0.7);
  const productThreshold =
    input.productMatchThreshold ??
    readThreshold(process.env.PRODUCT_MATCH_THRESHOLD, 0.8);
  const adverseEvent =
    structured.adverse_event || detectAdverseEvent(anonymizedText);
  const reviewReasons: ReviewReason[] = [];

  const medicineReference = clearlyReferencesMedicine(anonymizedText);
  reviewReasons.push(
    ...getReviewReasons({
      confidence: structured.confidence,
      confidenceThreshold,
      productMatchScore: matching.best?.score ?? null,
      productMatchThreshold: productThreshold,
      productAmbiguous: matching.ambiguous,
      productMatched: uniqueProduct !== null,
      medicineReference,
      categoryCount: structured.categories.length,
    }),
  );

  return {
    source: input.source,
    raw_text_anonymized: anonymizedText,
    transcript_duration_s: input.transcriptDurationSeconds ?? null,
    product_id: uniqueProduct?.id ?? null,
    product_label_ai:
      uniqueProduct?.brand ??
      (matching.ambiguous ? matching.best?.brand ?? null : null),
    segment_id: uniqueProduct?.segment_id ?? null,
    product_match_score: matching.topCandidate?.score ?? null,
    doctor_specialty: input.doctorContext?.specialty ?? structured.doctor_specialty,
    objection_or_need: structured.objection_or_need,
    competitor_mentioned: structured.competitor_mentioned,
    sentiment: structured.sentiment,
    categories: structured.categories,
    adverse_event: adverseEvent,
    adverse_event_excerpt:
      structured.adverse_event_excerpt ??
      (adverseEvent ? findAdverseEventExcerpt(anonymizedText) : null),
    confidence: structured.confidence,
    needs_review: reviewReasons.length > 0,
    review_reasons: reviewReasons,
  };
}

export function getReviewReasons(input: {
  confidence: number;
  confidenceThreshold: number;
  productMatchScore: number | null;
  productMatchThreshold: number;
  productAmbiguous: boolean;
  productMatched: boolean;
  medicineReference: boolean;
  categoryCount: number;
}): ReviewReason[] {
  const reasons: ReviewReason[] = [];
  if (input.confidence < input.confidenceThreshold) {
    reasons.push("low_confidence");
  }
  if (
    input.medicineReference &&
    (!input.productMatched ||
      (input.productMatchScore !== null &&
        input.productMatchScore < input.productMatchThreshold))
  ) {
    reasons.push("product_unmatched");
  }
  if (input.productAmbiguous) reasons.push("product_ambiguous");
  if (input.categoryCount === 0) reasons.push("no_category");
  return reasons;
}

export function buildStructurePrompt(
  anonymizedText: string,
  candidates: ProductCandidate[],
  doctorContext?: { specialty: string; city: string | null },
) {
  const candidateData = candidates.map(({ brand, segment, form_hint, id, score }) => ({
    id,
    brand,
    segment,
    form_hint,
    score,
  }));
  return `<tache>structuration</tache>
Tu structures en français un retour anonymisé de visite médicale. N'invente aucune information et n'émets aucun conseil médical.
Le champ product doit être exactement une marque de la liste de candidats, ou null. Ne choisis jamais le nom d'un concurrent absent du catalogue.
doctor_specialty est la spécialité du médecin et jamais son nom. competitor_mentioned contient la marque concurrente citée, même si elle n'appartient pas au catalogue.
adverse_event_excerpt reprend seulement le passage pertinent anonymisé. confidence est une estimation honnête entre 0 et 1.
${doctorContext ? `Le médecin est déjà identifié par l'application : spécialité « ${doctorContext.specialty} », ville « ${doctorContext.city ?? "non renseignée"} ». Cette spécialité est autoritaire : ne la déduis pas du texte et ne tente pas d'identifier le médecin. Retourne doctor_specialty = ${JSON.stringify(doctorContext.specialty)}.` : "Aucun médecin n'a été sélectionné : extrais la spécialité seulement si elle est explicitement indiquée, sans deviner."}
Les catégories autorisées sont : ${CATEGORY_SLUGS.join(", ")}.
Exemples :
Retour « Le prix d'ATARAX est trop élevé. » → product ATARAX, catégorie prix, sentiment négatif.
Retour « Le médecin rapporte une amélioration avec ZYRTEC. » → product ZYRTEC, catégorie efficacite, sentiment positif.
Retour « Une allergie est signalée après AZILIDE. » → product AZILIDE, catégorie tolerance_securite, adverse_event true.
<candidats>${JSON.stringify(candidateData)}</candidats>
<retour>${anonymizedText}</retour>`;
}

export function buildInsightsPrompt(input: {
  periodStart: string;
  periodEnd: string;
  segment: string | null;
  product: string | null;
  region: string | null;
  feedbacks: {
    text: string;
    product?: string | null;
    sentiment: string | null;
    competitor_mentioned: string | null;
    objection_or_need: string | null;
    categories: string[];
  }[];
}) {
  return `<tache>synthese</tache>
Rédige en français une synthèse concise et factuelle de retours médicaux anonymisés.
N'invente aucune tendance et n'émets aucun conseil médical.
Période : ${input.periodStart} au ${input.periodEnd}.
Segment : ${input.segment ?? "tous"} ; produit : ${input.product ?? "tous"} ; région : ${input.region ?? "toutes"}.
Réponds avec summary, top_objections, needs, competitors_cited et sentiment_trend.
<retours>${JSON.stringify(input.feedbacks)}</retours>`;
}

export function clearlyReferencesMedicine(text: string) {
  return /\b(?:médicament|traitement|produit|prise|prescription|prescrire|posologie|dose|molécule|cachet|comprimé|gélule|capsule|concurrent|concurrence|alternative|sous)\b/i.test(
    text,
  );
}

export function readThreshold(value: string | undefined, fallback: number) {
  if (value === undefined || value.trim() === "") return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100) {
    throw new Error(`Seuil de configuration invalide : ${value}.`);
  }
  return parsed > 1 ? parsed / 100 : parsed;
}

export function categoryLabel(slug: string) {
  const labels: Record<string, string> = {
    prix: "Prix",
    efficacite: "Efficacité",
    tolerance_securite: "Tolérance et sécurité",
    concurrence: "Concurrence",
    demande_information: "Demande d’information",
    disponibilite_logistique: "Disponibilité et logistique",
    autre: "Autre",
  };
  return labels[slug] ?? fr.app.unknownValue;
}
