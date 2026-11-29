import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const baseUrl =
  process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const demoPassword = process.env.DEMO_USER_PASSWORD;

const missingVariables = [
  !baseUrl && "NEXT_PUBLIC_SUPABASE_URL (ou SUPABASE_URL)",
  !serviceKey && "SUPABASE_SERVICE_ROLE_KEY",
  !demoPassword && "DEMO_USER_PASSWORD",
].filter(Boolean);

if (missingVariables.length > 0) {
  throw new Error(`Variables d'environnement manquantes pour le seed : ${missingVariables.join(", ")}.`);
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
  const body = await response.text();
  if (!body.trim()) return null;
  try {
    return JSON.parse(body);
  } catch (error) {
    throw new Error(`Réponse JSON invalide pour ${options.method ?? "GET"} ${path}.`, {
      cause: error,
    });
  }
}

async function upsert(table, rows, conflict) {
  if (rows.length === 0) return;
  await request(`/rest/v1/${table}?on_conflict=${encodeURIComponent(conflict)}`, {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify(rows),
  });
}

function stableId(key) {
  const hex = createHash("sha256").update(key).digest("hex").slice(0, 32);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20)}`;
}

function parseCsv(source) {
  source = source.replace(/^\uFEFF/, "");
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let index = 0; index < source.length; index += 1) {
    const character = source[index];
    if (quoted) {
      if (character === '"' && source[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
      } else {
        field += character;
      }
    } else if (character === '"') {
      quoted = true;
    } else if (character === ",") {
      row.push(field);
      field = "";
    } else if (character === "\n" || character === "\r") {
      if (character === "\r" && source[index + 1] === "\n") index += 1;
      row.push(field);
      if (row.some((cell) => cell !== "")) rows.push(row);
      row = [];
      field = "";
    } else {
      field += character;
    }
  }
  if (quoted) throw new Error("Le CSV catalogue contient un champ entre guillemets non fermé.");
  if (field !== "" || row.length > 0) {
    row.push(field);
    if (row.some((cell) => cell !== "")) rows.push(row);
  }
  const [header, ...records] = rows;
  if (header?.join(",") !== "segment,brand,form_hint,presentations") {
    throw new Error("En-tête CSV Sothema inattendu.");
  }
  return records.map((record, index) => {
    if (record.length !== header.length || record.some((value) => !value.trim())) {
      throw new Error(`Ligne CSV invalide : ${index + 2}.`);
    }
    return {
      segment: record[0].trim(),
      brand: record[1].trim().toUpperCase(),
      form_hint: record[2].trim(),
      presentations: record[3].split(" | ").map((item) => item.trim()).filter(Boolean),
    };
  });
}

const territoryNames = ["Casablanca", "Rabat", "Marrakech-Safi"];
const territoryIds = new Map(
  territoryNames.map((name) => [name, stableId(`territory:${name}`)]),
);
const territoryRows = territoryNames.map((name, index) => ({
  id: territoryIds.get(name),
  name,
  kind: index === 2 ? "region" : "city",
  parent_id: null,
}));

const managers = [
  {
    email: "manager.demo@example.test",
    full_name: "Gestionnaire Démo Casablanca",
    territory: "Casablanca",
    region: "Casablanca",
  },
  {
    email: "manager.rabat.demo@example.test",
    full_name: "Gestionnaire Démo Rabat",
    territory: "Rabat",
    region: "Rabat",
  },
  {
    email: "manager.marrakech.demo@example.test",
    full_name: "Gestionnaire Démo Marrakech",
    territory: "Marrakech-Safi",
    region: "Marrakech-Safi",
  },
];
const msrs = [
  {
    email: "msr.demo@example.test",
    full_name: "Délégué Démo Casablanca 01",
    territory: "Casablanca",
    manager_email: managers[0].email,
  },
  {
    email: "msr.casablanca.2.demo@example.test",
    full_name: "Délégué Démo Casablanca 02",
    territory: "Casablanca",
    manager_email: managers[0].email,
  },
  {
    email: "msr.rabat.1.demo@example.test",
    full_name: "Délégué Démo Rabat 01",
    territory: "Rabat",
    manager_email: managers[1].email,
  },
  {
    email: "msr.rabat.2.demo@example.test",
    full_name: "Délégué Démo Rabat 02",
    territory: "Rabat",
    manager_email: managers[1].email,
  },
  {
    email: "msr.marrakech.1.demo@example.test",
    full_name: "Délégué Démo Marrakech 01",
    territory: "Marrakech-Safi",
    manager_email: managers[2].email,
  },
  {
    email: "msr.marrakech.2.demo@example.test",
    full_name: "Délégué Démo Marrakech 02",
    territory: "Marrakech-Safi",
    manager_email: managers[2].email,
  },
];
const roles = [
  ...managers.map((manager) => ({
    ...manager,
    role: "manager",
    region: manager.region,
    territory_name: manager.territory,
  })),
  ...msrs.map((msr) => ({
    ...msr,
    role: "msr",
    region: msr.territory,
    territory_name: msr.territory,
  })),
  {
    email: "marketing.demo@example.test",
    full_name: "Équipe Marketing Démo",
    role: "marketing",
    region: "National",
  },
  {
    email: "pharmacovigilance.demo@example.test",
    full_name: "Équipe Pharmacovigilance Démo",
    role: "pharmacovigilance",
    region: "National",
  },
  {
    email: "admin.demo@example.test",
    full_name: "Administration Démo",
    role: "admin",
    region: "National",
  },
];

const categoryRows = [
  ["prix", "Prix"],
  ["efficacite", "Efficacité"],
  ["tolerance_securite", "Tolérance et sécurité"],
  ["concurrence", "Concurrence"],
  ["demande_information", "Demande d’information"],
  ["disponibilite_logistique", "Disponibilité et logistique"],
  ["autre", "Autre"],
].map(([slug, label_fr], index) => ({
  id: `30000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
  slug,
  label_fr,
  active: true,
}));

const demoEntries = [
  ["Allergologie", "ATARAX", "Le médecin demande le prix d’ATARAX pour les patients qui ne disposent pas d’une complémentaire.", "prix", "mitigé"],
  ["Allergologie", "ZYRTEC", "Le médecin rapporte un soulagement satisfaisant avec ZYRTEC chez plusieurs patients.", "efficacite", "positif"],
  ["Antibiotique", "ALFATIL", "Le médecin souhaite une fiche sur les modalités de prise d’ALFATIL.", "demande_information", "mitigé"],
  ["Antibiotique", "AZILIDE", "Une patiente a signalé une éruption cutanée après AZILIDE.", "tolerance_securite", "négatif"],
  ["Cancérologie", "ALKERAN", "Le médecin demande des informations complémentaires sur la présentation d’ALKERAN.", "demande_information", "mitigé"],
  ["Cancérologie", "GEMZAR", "Le médecin rapporte une nausée après l’administration de GEMZAR.", "tolerance_securite", "négatif"],
  ["Cardiologie", "FENOGAL", "Le médecin juge le coût de FENOGAL élevé pour certains patients.", "prix", "négatif"],
  ["Cardiologie", "ZANIDIP", "Le médecin observe une amélioration avec ZANIDIP et souhaite poursuivre le suivi.", "efficacite", "positif"],
  ["Dentaire", "SIGNAL", "Le médecin demande si SIGNAL existe dans un autre format de présentation.", "demande_information", "mitigé"],
  ["Dentaire", "SIGNAL", "Le praticien indique que le prix de SIGNAL est un frein pour certains patients.", "prix", "négatif"],
  ["Dermatologie", "CLOBEX", "La dermatologue signale une démangeaison persistante après l’utilisation de CLOBEX.", "tolerance_securite", "négatif"],
  ["Dermatologie", "DIFFERINE", "La dermatologue trouve les résultats de DIFFERINE satisfaisants.", "efficacite", "positif"],
  ["Endocrinologie", "HUMALOG", "Le médecin souhaite une information sur la conservation de HUMALOG.", "demande_information", "mitigé"],
  ["Endocrinologie", "MINIRIN", "Le médecin mentionne un vertige après le début du traitement par MINIRIN.", "tolerance_securite", "négatif"],
  ["Gastro-entérologie", "PENTASA", "Le médecin compare PENTASA à un concurrent et souhaite recevoir les données comparatives.", "concurrence", "mitigé"],
  ["Gastro-entérologie", "LAEVOLAC", "Le médecin rapporte une bonne tolérance de LAEVOLAC.", "tolerance_securite", "positif"],
  ["Gynécologie", "MENOPUR", "Le médecin souhaite une documentation sur la présentation de MENOPUR.", "demande_information", "mitigé"],
  ["Gynécologie", "NORLEVO", "Le médecin demande si NORLEVO est disponible dans les pharmacies du secteur.", "disponibilite_logistique", "mitigé"],
  ["Ophtalmologie", "AZARGA10", "L’ophtalmologue rapporte une amélioration avec AZARGA10.", "efficacite", "positif"],
  ["Ophtalmologie", "TOBREX", "Un patient a présenté une allergie après la prise de TOBREX.", "tolerance_securite", "négatif"],
  ["ORL", "AGYRAX", "Le médecin cite une spécialité concurrente et souhaite comparer son prix avec AGYRAX.", "concurrence", "mitigé"],
  ["ORL", "RHINOFLUIMUCIL", "Le médecin signale une rupture ponctuelle de RHINOFLUIMUCIL.", "disponibilite_logistique", "négatif"],
  ["Pédiatrie", "COQ PARACETAMOL", "Le pédiatre demande une information sur la présentation de COQ PARACETAMOL.", "demande_information", "mitigé"],
  ["Pédiatrie", "NOVALAC", "Le médecin rapporte une bonne acceptation de NOVALAC par les familles.", "efficacite", "positif"],
  ["Pneumologie", "COQ PARACETAMOL", "Le pneumologue demande le prix de COQ PARACETAMOL.", "prix", "mitigé"],
  ["Pneumologie", "XANTHIUM", "Le médecin signale une gêne respiratoire inhabituelle après XANTHIUM.", "tolerance_securite", "négatif"],
  ["Réanimation", "MORPHINE", "Le médecin demande des précisions sur les présentations de MORPHINE.", "demande_information", "mitigé"],
  ["Réanimation", "GLUCOSE SOFLEX", "Le médecin rapporte une bonne disponibilité de GLUCOSE SOFLEX.", "disponibilite_logistique", "positif"],
  ["Rhumatologie", "ISOLONE", "Le rhumatologue rapporte une intolérance après la prise d’ISOLONE.", "tolerance_securite", "négatif"],
  ["Rhumatologie", "PROLIA", "Le médecin souhaite comparer PROLIA à un concurrent cité au cabinet.", "concurrence", "mitigé"],
  ["Système nerveux central (SNC)", "CYMBALTA", "Le médecin rapporte une nausée légère après le début de CYMBALTA.", "tolerance_securite", "négatif"],
  ["Système nerveux central (SNC)", "NOOTROPYL", "Le médecin apprécie le profil de NOOTROPYL et souhaite poursuivre l’évaluation.", "efficacite", "positif"],
];

const doctorSpecialties = [
  "médecine générale",
  "pédiatrie",
  "cardiologie",
  "gynécologie",
  "ORL",
  "pneumologie",
  "rhumatologie",
  "dermatologie",
  "gastro-entérologie",
  "endocrinologie",
  "urologie",
];
const doctors = Array.from({ length: 30 }, (_, index) => {
  const territoryIndex = Math.floor(index / 10);
  const territory = territoryNames[territoryIndex];
  const number = String(index + 1).padStart(2, "0");
  return {
    id: stableId(`doctor:DEMO-DOC-${number}`),
    external_ref: `DEMO-DOC-${number}`,
    full_name: `Dr Exemple ${number}`,
    specialty: doctorSpecialties[index % doctorSpecialties.length],
    city: territory === "Marrakech-Safi" ? "Marrakech" : territory,
    territory_id: territoryIds.get(territory),
    sector: ["public", "private", "mixed"][index % 3],
    priority: ["A", "B", "C"][index % 3],
    is_active: true,
    territory_name: territory,
  };
});

const csvPath = fileURLToPath(new URL("./data/sothema_products.csv", import.meta.url));
const catalogue = parseCsv(await readFile(csvPath, "utf8"));
const catalogueKeys = new Set(catalogue.map(({ segment, brand }) => `${segment}\0${brand}`));
for (const [segment, brand] of demoEntries) {
  if (!catalogueKeys.has(`${segment}\0${brand}`)) {
    throw new Error(`Le retour de démonstration utilise un produit absent du catalogue : ${segment}/${brand}.`);
  }
}

const segments = [...new Set(catalogue.map(({ segment }) => segment))];
const segmentIds = new Map(segments.map((name) => [name, stableId(`segment:${name}`)]));
const productIds = new Map(
  catalogue.map(({ segment, brand }) => [
    `${segment}\0${brand}`,
    stableId(`product:${segment}\0${brand}`),
  ]),
);

const authResponse = await request("/auth/v1/admin/users?page=1&per_page=1000");
const authUsers = authResponse.users ?? [];
const usersWithIds = [];
for (const user of roles) {
  const existing = authUsers.find(
    (candidate) => candidate.email?.toLowerCase() === user.email.toLowerCase(),
  );
  const created = existing
    ? await request(`/auth/v1/admin/users/${encodeURIComponent(existing.id)}`, {
        method: "PUT",
        body: JSON.stringify({
          password: demoPassword,
          email_confirm: true,
          user_metadata: { full_name: user.full_name },
        }),
      })
    : await request("/auth/v1/admin/users", {
        method: "POST",
        body: JSON.stringify({
          email: user.email,
          password: demoPassword,
          email_confirm: true,
          user_metadata: { full_name: user.full_name },
        }),
      });
  if (!created.id) throw new Error(`L’identifiant Auth manque pour ${user.email}.`);
  usersWithIds.push({ ...user, id: created.id });
}

const userIdsByEmail = new Map(usersWithIds.map((user) => [user.email, user.id]));
await upsert("territories", territoryRows, "id");
await upsert(
  "profiles",
  usersWithIds.map(({ id, full_name, role, region, manager_email = null, territory_name = null }) => ({
    id,
    full_name,
    role,
    region,
    manager_id: manager_email ? userIdsByEmail.get(manager_email) : null,
    territory_id: territory_name ? territoryIds.get(territory_name) : null,
  })),
  "id",
);
await upsert(
  "doctors",
  doctors.map(({ territory_name: _territoryName, ...doctor }) => doctor),
  "external_ref",
);
const portfolioRows = msrs.flatMap((msr, msrIndex) => {
  const territoryIndex = Math.floor(msrIndex / 2);
  const firstDoctor = territoryIndex * 10;
  const localStart = msrIndex % 2 === 0 ? 0 : 2;
  return Array.from({ length: 8 }, (_, offset) => {
    const doctorIndex = firstDoctor + localStart + offset;
    return {
      msr_id: userIdsByEmail.get(msr.email),
      doctor_id: doctors[doctorIndex].id,
      visit_frequency_days: [14, 30, 45][doctorIndex % 3],
    };
  });
});
await upsert("msr_doctors", portfolioRows, "msr_id,doctor_id");
await upsert(
  "therapeutic_segments",
  segments.map((name) => ({
    id: segmentIds.get(name),
    name,
    active: true,
  })),
  "id",
);
await upsert(
  "products",
  catalogue.map(({ segment, brand, form_hint, presentations }) => ({
    id: productIds.get(`${segment}\0${brand}`),
    name: brand,
    brand,
    segment_id: segmentIds.get(segment),
    form_hint,
    presentations,
    active: true,
  })),
  "segment_id,brand",
);
await request("/rest/v1/products?segment_id=is.null", {
  method: "PATCH",
  headers: { Prefer: "return=minimal" },
  body: JSON.stringify({ active: false }),
});
await upsert("categories", categoryRows, "slug");

const categoryIds = new Map(categoryRows.map(({ slug, id }) => [slug, id]));
const feedbacks = demoEntries.map(([segment, brand, text, category, sentiment], index) => {
  const doctorIndex = index % doctors.length;
  const territoryIndex = Math.floor(doctorIndex / 10);
  const localDoctorIndex = doctorIndex % 10;
  const assignedMsrIndex = territoryIndex * 2 + (localDoctorIndex >= 8 ? 1 : 0);
  const authorEmail = msrs[assignedMsrIndex].email;
  return {
    id: stableId(`demo-feedback:${index + 1}`),
    msr_id: userIdsByEmail.get(authorEmail),
    doctor_id: doctors[doctorIndex].id,
    territory_id: territoryIds.get(doctors[doctorIndex].territory_name),
    manager_id: userIdsByEmail.get(managers[territoryIndex].email),
    created_at: new Date(Date.now() - index * 86_400_000).toISOString(),
    source: "text",
    raw_text_anonymized: text,
    product_id: productIds.get(`${segment}\0${brand}`),
    product_label_ai: brand,
    segment_id: segmentIds.get(segment),
    product_match_score: 1,
    review_reasons: [],
    doctor_specialty: doctors[doctorIndex].specialty,
    objection_or_need: text,
    competitor_mentioned: null,
    sentiment,
    adverse_event: category === "tolerance_securite",
    adverse_event_excerpt: category === "tolerance_securite" ? text : null,
    confidence: 0.9,
    needs_review: false,
    region: doctors[doctorIndex].territory_name,
    processing_status: "completed",
  };
});
await upsert("feedbacks", feedbacks, "id");
await upsert(
  "feedback_categories",
  feedbacks.map((feedback, index) => ({
    feedback_id: feedback.id,
    category_id: categoryIds.get(demoEntries[index][3]),
  })),
  "feedback_id,category_id",
);
await upsert(
  "alerts",
  feedbacks
    .filter((feedback) => feedback.adverse_event)
    .map((feedback) => ({
      id: stableId(`demo-alert:${feedback.id}`),
      feedback_id: feedback.id,
      type: "adverse_event",
      status: "open",
    })),
  "feedback_id",
);

console.log(
  `Seed terminé : ${usersWithIds.length} comptes, ${territoryRows.length} territoires, ${doctors.length} médecins fictifs, ${portfolioRows.length} liens de portefeuille, ${segments.length} segments, ${catalogue.length} produits, ${feedbacks.length} retours.`,
);
