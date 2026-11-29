export type DashboardProduct = {
  id: string;
  name: string;
  brand: string;
  segment_id: string | null;
  segment_name: string | null;
  form_hint: string | null;
  presentations: string[];
};

export type DashboardSegment = {
  id: string;
  name: string;
  active: boolean;
};

export type DashboardCategory = {
  slug: string;
  label_fr: string;
};

export type DashboardFeedback = {
  id: string;
  created_at: string;
  region: string | null;
  msr_id: string;
  doctor_id: string | null;
  territory_id: string | null;
  manager_id: string | null;
  product_id: string | null;
  segment_id: string | null;
  product_label_ai: string | null;
  doctor_specialty: string | null;
  objection_or_need: string | null;
  competitor_mentioned: string | null;
  sentiment: "positif" | "mitigé" | "négatif" | null;
  adverse_event: boolean;
  adverse_event_excerpt: string | null;
  needs_review: boolean;
  confidence: number | null;
  review_reasons: string[];
  doctor: {
    full_name: string;
    specialty: string;
    city: string | null;
  } | null;
  feedback_categories: {
    categories: DashboardCategory | null;
  }[];
};

export type FeedbackRow = Omit<DashboardFeedback, "feedback_categories"> & {
  categories: DashboardCategory[];
  segment_name: string | null;
};
