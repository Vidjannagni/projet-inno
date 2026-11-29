import { readFile } from "node:fs/promises";
import { processFeedback, type ProcessedFeedback } from "../web/src/lib/ai/pipeline";
import type { CatalogueProduct } from "../web/src/lib/ai/product-matcher";

type EvaluationCase = {
  id: string;
  segment: string | null;
  text: string;
  scenario?: "no_brand" | "competitor" | "multiple_products" | "misspelled_brand" | "ambiguous_brand";
  expected: {
    product: string | null;
    competitor_mentioned: string | null;
    sentiment: "positif" | "mitigé" | "négatif";
    categories: string[];
    adverse_event: boolean;
  };
};

const REQUIRED_SEGMENTS = [
  "Allergologie",
  "Antibiotique",
  "Cancérologie",
  "Cardiologie",
  "Dentaire",
  "Dermatologie",
  "Endocrinologie",
  "Gastro-entérologie",
  "Gynécologie",
  "Ophtalmologie",
  "ORL",
  "Pédiatrie",
  "Pneumologie",
  "Réanimation",
  "Rhumatologie",
  "Système nerveux central (SNC)",
];

async function main() {
  const dataset = await readFile(new URL("./feedbacks.jsonl", import.meta.url), "utf8");
  const examples = dataset
    .split(/\r?\n/u)
    .filter(Boolean)
    .map((line) => JSON.parse(line) as EvaluationCase);

  if (examples.length !== 40) {
    throw new Error(`Le jeu d'évaluation doit contenir 40 cas, reçu : ${examples.length}.`);
  }

  for (const segment of REQUIRED_SEGMENTS) {
    const count = examples.filter((example) => example.segment === segment).length;
    if (count < 2) {
      throw new Error(`Le segment ${segment} doit avoir au moins deux cas (reçu : ${count}).`);
    }
    for (const scenario of [
      "no_brand",
      "competitor",
      "multiple_products",
      "misspelled_brand",
      "ambiguous_brand",
    ] as const) {
      if (!examples.some((example) => example.scenario === scenario)) {
        throw new Error(`Le jeu d'évaluation ne couvre pas le cas spécial ${scenario}.`);
      }
    }
  }

  process.env.LLM_PROVIDER = "mock";
  process.env.STT_PROVIDER = "mock";

  const productPairs = new Map<string, CatalogueProduct>();
  for (const example of examples) {
    if (!example.expected.product || !example.segment) continue;
    const key = `${example.segment}\u0000${example.expected.product}`;
    if (!productPairs.has(key)) {
      productPairs.set(key, {
        id: `evaluation-${productPairs.size + 1}`,
        brand: example.expected.product,
        segment_id: example.segment,
        segment: example.segment,
        form_hint: "",
      });
    }
  }
  for (const segment of ["Pédiatrie", "Pneumologie"]) {
    const key = `${segment}\u0000COQ PARACETAMOL`;
    if (!productPairs.has(key)) {
      productPairs.set(key, {
        id: `evaluation-${productPairs.size + 1}`,
        brand: "COQ PARACETAMOL",
        segment_id: segment,
        segment,
        form_hint: "",
      });
    }
  }

  const catalogue = [...productPairs.values()];
  const results: { example: EvaluationCase; actual: ProcessedFeedback }[] = [];
  for (const example of examples) {
    results.push({
      example,
      actual: await processFeedback({
        text: example.text,
        source: "text",
        catalogue,
      }),
    });
  }

  const categoryCorrect = results.filter(({ example, actual }) =>
    sameSet(example.expected.categories, actual.categories),
  ).length;
  const productCorrect = results.filter(({ example, actual }) => {
    const actualProduct =
      catalogue.find((product) => product.id === actual.product_id)?.brand ?? null;
    return actualProduct === example.expected.product;
  }).length;
  const competitorCorrect = results.filter(
    ({ example, actual }) =>
      actual.competitor_mentioned === example.expected.competitor_mentioned,
  ).length;
  const sentimentCorrect = results.filter(
    ({ example, actual }) => actual.sentiment === example.expected.sentiment,
  ).length;
  const adverseCases = results.filter(({ example }) => example.expected.adverse_event);
  const adverseDetected = adverseCases.filter(({ actual }) => actual.adverse_event).length;
  const adverseRecall = adverseDetected / adverseCases.length;

  console.log(`Cas évalués : ${results.length}`);
  printMetric("Exactitude des catégories", categoryCorrect, results.length);
  printMetric("Exactitude du produit", productCorrect, results.length);
  printMetric("Exactitude des concurrents", competitorCorrect, results.length);
  printMetric("Exactitude du sentiment", sentimentCorrect, results.length);
  printMetric("Rappel des événements indésirables", adverseDetected, adverseCases.length);

  const failures = results.filter(({ example, actual }) => {
    const actualProduct =
      catalogue.find((product) => product.id === actual.product_id)?.brand ?? null;
    return (
      !sameSet(example.expected.categories, actual.categories) ||
      actualProduct !== example.expected.product ||
      actual.competitor_mentioned !== example.expected.competitor_mentioned ||
      actual.sentiment !== example.expected.sentiment ||
      (example.expected.adverse_event && !actual.adverse_event)
    );
  });
  if (failures.length > 0) {
    console.error("\nCas en échec :");
    for (const { example, actual } of failures) {
      const actualProduct =
        catalogue.find((product) => product.id === actual.product_id)?.brand ?? null;
      console.error(
        `${example.id}: produit=${actualProduct ?? "null"}, catégories=${actual.categories.join(",")}, ` +
          `concurrent=${actual.competitor_mentioned ?? "null"}, sentiment=${actual.sentiment}, ` +
          `événement=${actual.adverse_event}`,
      );
    }
  }
  if (adverseRecall !== 1) {
    throw new Error("Le rappel des événements indésirables doit être de 100 %.");
  }
  if (failures.length > 0) {
    throw new Error(`${failures.length} cas d'évaluation ne correspondent pas aux attendus.`);
  }
}

function sameSet(expected: string[], actual: string[]) {
  return (
    expected.length === actual.length &&
    expected.every((value) => actual.includes(value))
  );
}

function printMetric(label: string, correct: number, total: number) {
  console.log(`${label} : ${percentage(correct, total)} % (${correct}/${total})`);
}

function percentage(correct: number, total: number) {
  return total === 0 ? "0.0" : ((correct / total) * 100).toFixed(1);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
