export type DashboardProduct = {
  id: string;
  name: string;
};

export type DashboardCategory = {
  slug: string;
  label_fr: string;
};

export type DashboardFeedback = {
  id: string;
  created_at: string;
  region: string | null;
  product_id: string | null;
  product_label_ai: string | null;
  doctor_specialty: string | null;
  objection_or_need: string | null;
  competitor_mentioned: string | null;
  sentiment: "positif" | "mitigé" | "négatif" | null;
  adverse_event: boolean;
  adverse_event_excerpt: string | null;
  needs_review: boolean;
  confidence: number | null;
  feedback_categories: {
    categories: DashboardCategory | null;
  }[];
};

export type FeedbackRow = Omit<DashboardFeedback, "feedback_categories"> & {
  categories: DashboardCategory[];
};
