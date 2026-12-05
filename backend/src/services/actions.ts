import { z } from "zod";
import { completeJson } from "../lib/ai/llm.js";

const DecisionSchema = z.object({
  title: z.string().min(5).max(120),
  action: z.string().min(10).max(500),
}).strict();

export type DecisionSource = {
  id: string;
  created_at: string;
  raw_text_anonymized: string;
  doctor_id: string | null;
  categories: string[];
  competitor_mentioned: string | null;
  adverse_event: boolean;
};

export type DecisionAction = z.infer<typeof DecisionSchema> & {
  id: string;
  priority: "critique" | "haute" | "opportunite";
  source_observation_ids: string[];
  sources: {
    id: string;
    created_at: string;
    excerpt: string;
    doctor_id: string | null;
  }[];
};

export async function generateDecisionActions(rows: DecisionSource[]): Promise<DecisionAction[]> {
  const signals = rows.filter((row) =>
    row.adverse_event ||
    row.categories.some((category) =>
      ["concurrence", "demande_information", "disponibilite_logistique"].includes(category),
    ),
  );
  return Promise.all(signals.map(async (row) => {
    const priority = row.adverse_event
      ? "critique"
      : row.categories.includes("concurrence") || row.competitor_mentioned
        ? "haute"
        : "opportunite";
    const result = await completeJson(
      `<tache>action</tache>
Propose une seule action marketing concise, factuelle et non médicale à partir de cette observation anonymisée.
Ne déduis aucun chiffre, acteur ou fait absent de la source. Ne cite aucun nom de patient.
<observation>${JSON.stringify({
        texte: row.raw_text_anonymized,
        categories: row.categories,
        concurrent: row.competitor_mentioned,
      })}</observation>`,
      DecisionSchema,
    );
    return {
      ...result,
      id: `action-${row.id}`,
      priority,
      source_observation_ids: [row.id],
      sources: [{
        id: row.id,
        created_at: row.created_at,
        excerpt: row.raw_text_anonymized,
        doctor_id: row.doctor_id,
      }],
    };
  }));
}
