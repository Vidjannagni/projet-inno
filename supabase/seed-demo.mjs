import { randomUUID } from "node:crypto";

const baseUrl = process.env.SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const demoPassword = process.env.DEMO_USER_PASSWORD;

if (!baseUrl || !serviceKey || !demoPassword) {
  throw new Error(
    "Définissez SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY et DEMO_USER_PASSWORD avant le seed.",
  );
}

const headers = {
  apikey: serviceKey,
  Authorization: `Bearer ${serviceKey}`,
  "Content-Type": "application/json",
};

async function request(path, options = {}) {
  const response = await fetch(`${baseUrl.replace(/\/$/, "")}${path}`, {
    ...options,
    headers: { ...headers, ...options.headers },
  });
  if (!response.ok) {
    throw new Error(`${options.method ?? "GET"} ${path}: ${await response.text()}`);
  }
  if (response.status === 204) return null;
  return response.json();
}

async function upsert(table, rows, conflict) {
  if (rows.length === 0) return;
  await request(
    `/rest/v1/${table}?on_conflict=${encodeURIComponent(conflict)}`,
    {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify(rows),
    },
  );
}

const users = [
  {
    email: "msr.demo@example.test",
    full_name: "Camille Martin",
    role: "msr",
    region: "Île-de-France",
    manager_email: "manager.demo@example.test",
  },
  {
    email: "manager.demo@example.test",
    full_name: "Alex Bernard",
    role: "manager",
    region: "Île-de-France",
  },
  {
    email: "marketing.demo@example.test",
    full_name: "Louise Petit",
    role: "marketing",
    region: "National",
  },
  {
    email: "pharmacovigilance.demo@example.test",
    full_name: "Nora Robert",
    role: "pharmacovigilance",
    region: "National",
  },
  {
    email: "admin.demo@example.test",
    full_name: "Équipe administration",
    role: "admin",
    region: "National",
  },
];

const products = [
  { id: "20000000-0000-4000-8000-000000000001", name: "Cardioval", active: true },
  { id: "20000000-0000-4000-8000-000000000002", name: "Respira", active: true },
  { id: "20000000-0000-4000-8000-000000000003", name: "Dermalia", active: true },
  { id: "20000000-0000-4000-8000-000000000004", name: "Gastrovia", active: true },
];

const categories = [
  ["prix", "Prix"],
  ["efficacite", "Efficacité"],
  ["tolerance_securite", "Tolérance et sécurité"],
  ["concurrence", "Concurrence"],
  ["demande_information", "Demande d’information"],
  ["disponibilite_logistique", "Disponibilité et logistique"],
  ["autre", "Autre"],
].map(([slug, label_fr]) => ({ slug, label_fr, active: true }));

const entries = [
  ["Cardioval", "cardiologie", "Le médecin trouve le prix mensuel un peu élevé pour les patients sans complémentaire.", "Prix jugé élevé", null, "mitigé", "prix", false, null],
  ["Respira", "pneumologie", "Le médecin observe une amélioration rapide des symptômes chez plusieurs patients.", "Retour positif sur l’efficacité", null, "positif", "efficacite", false, null],
  ["Dermalia", "dermatologie", "Une patiente a signalé une éruption cutanée après le début du traitement, sans hospitalisation.", "Éruption cutanée rapportée", null, "négatif", "tolerance_securite", true, "Éruption cutanée rapportée"],
  ["Gastrovia", "gastro-entérologie", "Le praticien demande une comparaison avec le traitement concurrent GastroPlus.", "Comparaison demandée", "GastroPlus", "mitigé", "concurrence", false, null],
  ["Cardioval", "médecine générale", "Le médecin souhaite une fiche pratique sur les interactions médicamenteuses.", "Besoin d’information sur les interactions", null, "mitigé", "demande_information", false, null],
  ["Respira", "pneumologie", "Le pharmacien du secteur signale des ruptures ponctuelles de stock.", "Disponibilité irrégulière", null, "négatif", "disponibilite_logistique", false, null],
  ["Dermalia", "dermatologie", "Le médecin rapporte une bonne tolérance et une amélioration visible après quelques semaines.", "Efficacité et tolérance appréciées", null, "positif", "efficacite", false, null],
  ["Gastrovia", "gastro-entérologie", "Le patient a eu des nausées et des vertiges après la prise, symptômes résolus à l’arrêt.", "Nausées et vertiges signalés", null, "négatif", "tolerance_securite", true, "Nausées et vertiges après la prise"],
  ["Cardioval", "cardiologie", "Le prescripteur demande si une présentation avec un coût inférieur est prévue.", "Demande d’une option moins coûteuse", null, "mitigé", "prix", false, null],
  ["Respira", "médecine générale", "Le médecin cite AirZen comme alternative appréciée pour sa simplicité d’utilisation.", "Alternative concurrente citée", "AirZen", "mitigé", "concurrence", false, null],
  ["Dermalia", "dermatologie", "Le médecin voudrait davantage de données chez les patients âgés.", "Besoin de données chez les patients âgés", null, "mitigé", "demande_information", false, null],
  ["Gastrovia", "gastro-entérologie", "Les patients rapportent un soulagement satisfaisant et le médecin est favorable à la poursuite.", "Soulagement jugé satisfaisant", null, "positif", "efficacite", false, null],
  ["Cardioval", "médecine générale", "Une réaction allergique avec gonflement du visage a été rapportée, une consultation aux urgences a eu lieu.", "Allergie avec gonflement rapportée", null, "négatif", "tolerance_securite", true, "Réaction allergique avec gonflement du visage"],
  ["Respira", "pneumologie", "Le médecin demande une démonstration du dispositif d’administration.", "Demande de démonstration", null, "mitigé", "demande_information", false, null],
  ["Dermalia", "médecine générale", "Le médecin indique que le tarif est un frein pour certains patients.", "Tarif perçu comme un frein", null, "négatif", "prix", false, null],
  ["Gastrovia", "gastro-entérologie", "Les résultats sont comparables à ceux de Digestol selon le retour du cabinet.", "Comparaison avec Digestol", "Digestol", "mitigé", "concurrence", false, null],
  ["Cardioval", "cardiologie", "Le médecin ne constate pas d’amélioration suffisante de la tension chez quelques patients.", "Efficacité jugée insuffisante chez certains patients", null, "négatif", "efficacite", false, null],
  ["Respira", "pneumologie", "Un patient a présenté une gêne respiratoire inhabituelle et a été hospitalisé pour surveillance.", "Gêne respiratoire et hospitalisation", null, "négatif", "tolerance_securite", true, "Gêne respiratoire inhabituelle avec hospitalisation"],
  ["Dermalia", "dermatologie", "Le praticien souhaite connaître la durée recommandée du traitement.", "Question sur la durée du traitement", null, "mitigé", "demande_information", false, null],
  ["Gastrovia", "médecine générale", "Le produit est bien accepté, mais plusieurs pharmacies ont dû le commander.", "Commande parfois nécessaire en pharmacie", null, "mitigé", "disponibilite_logistique", false, null],
  ["Cardioval", "cardiologie", "Le médecin apprécie le profil d’efficacité et prévoit de le proposer à davantage de patients.", "Profil d’efficacité apprécié", null, "positif", "efficacite", false, null],
  ["Respira", "médecine générale", "Le coût par mois est supérieur à celui de Bronchial, ce qui limite la prescription.", "Écart de prix avec un concurrent", "Bronchial", "négatif", "prix", false, null],
  ["Dermalia", "dermatologie", "Un patient a décrit des démangeaisons persistantes, sans autre symptôme rapporté.", "Démangeaisons persistantes rapportées", null, "négatif", "tolerance_securite", true, "Démangeaisons persistantes"],
  ["Gastrovia", "gastro-entérologie", "Le médecin ne voit pas de différence d’efficacité avec le produit habituel.", "Efficacité similaire au traitement habituel", null, "mitigé", "efficacite", false, null],
  ["Cardioval", "médecine générale", "Le médecin souhaite un support à remettre aux patients sur les modalités de prise.", "Demande d’un support patient", null, "mitigé", "demande_information", false, null],
  ["Respira", "pneumologie", "Le cabinet confirme que le produit est disponible chez les grossistes locaux.", "Disponibilité confirmée", null, "positif", "disponibilite_logistique", false, null],
  ["Dermalia", "dermatologie", "Le médecin compare la facilité d’usage à celle de Cutisan et demande les études comparatives.", "Comparaison et données demandées", "Cutisan", "mitigé", "concurrence", false, null],
  ["Gastrovia", "gastro-entérologie", "Le patient a ressenti une intolérance digestive marquée avec vomissements après la première dose.", "Intolérance digestive rapportée", null, "négatif", "tolerance_securite", true, "Intolérance digestive avec vomissements"],
  ["Cardioval", "cardiologie", "Le médecin estime le prix acceptable compte tenu du bénéfice clinique observé.", "Rapport prix-bénéfice jugé acceptable", null, "positif", "prix", false, null],
  ["Respira", "pneumologie", "Le médecin demande une brochure résumant les indications et précautions d’emploi.", "Demande de brochure indications et précautions", null, "mitigé", "demande_information", false, null],
];

const roleUsers = await request("/auth/v1/admin/users?page=1&per_page=100");
const usersWithIds = [];
for (const user of users) {
  const existing = roleUsers.users.find((candidate) => candidate.email === user.email);
  let id = existing?.id;
  if (!existing) {
    const created = await request("/auth/v1/admin/users", {
      method: "POST",
      body: JSON.stringify({
        email: user.email,
        password: demoPassword,
        email_confirm: true,
        user_metadata: { full_name: user.full_name },
      }),
    });
    id = created.id;
  }
  if (!id) throw new Error(`L’identifiant Auth manque pour ${user.email}.`);
  usersWithIds.push({ ...user, id });
}

const userIdsByEmail = new Map(usersWithIds.map((user) => [user.email, user.id]));
await upsert(
  "profiles",
  usersWithIds.map(({ id, full_name, role, region, manager_email = null }) => ({
    id,
    full_name,
    role,
    region,
    manager_id: manager_email ? userIdsByEmail.get(manager_email) : null,
  })),
  "id",
);
await upsert("products", products, "id");
await upsert(
  "categories",
  categories.map((category) => ({
    ...category,
    id: `30000000-0000-4000-8000-${String(categories.indexOf(category) + 1).padStart(12, "0")}`,
  })),
  "slug",
);

const productIds = new Map(products.map(({ id, name }) => [name, id]));
const categoryIds = new Map(
  categories.map((category, index) => [
    category[0],
    `30000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
  ]),
);
const feedbacks = entries.map(
  ([
    product,
    doctor_specialty,
    raw_text_anonymized,
    objection_or_need,
    competitor_mentioned,
    sentiment,
    category,
    adverse_event,
    adverse_event_excerpt,
  ], index) => ({
    id: `40000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
    msr_id: usersWithIds[0].id,
    created_at: new Date(Date.now() - index * 86_400_000).toISOString(),
    source: "text",
    raw_text_anonymized,
    product_id: productIds.get(product),
    product_label_ai: product,
    doctor_specialty,
    objection_or_need,
    competitor_mentioned,
    sentiment,
    adverse_event,
    adverse_event_excerpt,
    confidence: index % 8 === 0 ? 0.62 : 0.91,
    needs_review: index % 8 === 0,
    region: users[0].region,
  }),
);
await upsert("feedbacks", feedbacks, "id");
await upsert(
  "feedback_categories",
  entries.map((entry, index) => ({
    feedback_id: feedbacks[index].id,
    category_id: categoryIds.get(entry[6]),
  })),
  "feedback_id,category_id",
);
await upsert(
  "alerts",
  feedbacks
    .filter((_, index) => entries[index][7])
    .map(({ id }) => ({
      id: randomUUID(),
      feedback_id: id,
      type: "adverse_event",
      status: "open",
    })),
  "feedback_id",
);

console.log(`Seed terminé : ${usersWithIds.length} comptes, ${products.length} produits, ${feedbacks.length} retours.`);
console.log("Comptes : msr.demo@example.test, manager.demo@example.test, marketing.demo@example.test, pharmacovigilance.demo@example.test, admin.demo@example.test");
