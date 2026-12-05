import { getSupabaseClient } from "./supabase";

export type Observation = {
  id: string;
  created_at: string;
  source: string;
  processing_status: string;
  raw_text_anonymized: string;
  doctor_id: string | null;
  product_label_ai: string | null;
  objection_or_need: string | null;
  sentiment: string | null;
  doctor: { full_name: string; specialty: string; city: string | null } | null;
  feedback_categories: {
    categories: { slug: string; label_fr: string } | null;
  }[];
};

export type Doctor = {
  id: string;
  full_name: string;
  specialty: string;
  city: string | null;
  priority: "A" | "B" | "C";
  visit_frequency_days: number | null;
};

export type MsrSummary = {
  period_start: string;
  observation_count_30d: number;
  categories: {
    concurrence: number;
    visites_medicales: number;
    produits_sothema: number;
  };
};

const apiUrl = process.env.EXPO_PUBLIC_API_URL?.replace(/\/+$/u, "");

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (!apiUrl) throw new Error("Configurez EXPO_PUBLIC_API_URL avec l’adresse réseau de l’API.");
  const { data: { session }, error } = await getSupabaseClient().auth.getSession();
  if (error) throw error;
  if (!session) throw new Error("Votre session a expiré. Reconnectez-vous.");

  const response = await fetch(`${apiUrl}${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${session.access_token}`,
      ...init.headers,
    },
  });
  const body: unknown = response.headers.get("content-type")?.includes("application/json")
    ? await response.json()
    : null;
  if (!response.ok) {
    const message = body && typeof body === "object" && "error" in body && typeof body.error === "string"
      ? body.error
      : "La requête a échoué.";
    throw new Error(message);
  }
  return body as T;
}

export async function loadMsrData() {
  const [summary, doctors, observations] = await Promise.all([
    apiRequest<MsrSummary>("/api/me/summary"),
    apiRequest<{ doctors: Doctor[] }>("/api/doctors"),
    apiRequest<{ observations: Observation[] }>("/api/observations"),
  ]);
  return { summary, doctors: doctors.doctors, observations: observations.observations };
}

export async function sendObservation(formData: FormData) {
  return apiRequest<{ observation_id: string; processing_status: string }>("/api/feedback", {
    method: "POST",
    body: formData,
  });
}
