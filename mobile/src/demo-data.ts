import type { Doctor, MsrSummary, Observation } from "./lib/api";

export const demoSummary: MsrSummary = {
  period_start: "2026-11-05T00:00:00.000Z",
  observation_count_30d: 1,
  categories: { concurrence: 1, visites_medicales: 1, produits_sothema: 0 },
};

export const demoDoctors: Doctor[] = [{
  id: "demo-doctor-1",
  full_name: "Dr Exemple",
  specialty: "Cardiologie",
  city: "Casablanca",
  priority: "A",
  visit_frequency_days: 30,
}];

export const demoObservations: Observation[] = [{
  id: "demo-observation-1",
  created_at: "2026-12-05T10:00:00.000Z",
  source: "voice",
  processing_status: "completed",
  raw_text_anonymized: "Exemple fictif : un concurrent propose une formation à un médecin.",
  doctor_id: "demo-doctor-1",
  product_label_ai: null,
  objection_or_need: "Formation proposée par un concurrent (exemple fictif).",
  sentiment: "neutre",
  doctor: { full_name: "Dr Exemple", specialty: "Cardiologie", city: "Casablanca" },
  feedback_categories: [{
    categories: { slug: "concurrence", label_fr: "Concurrence" },
  }],
}];
