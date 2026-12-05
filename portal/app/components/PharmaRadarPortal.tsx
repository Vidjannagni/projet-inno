"use client";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { getSupabaseClient } from "./supabase";
import { filterObservations } from "./filterObservations";
import { DemoPortal } from "./DemoPortal";

type Section = "overview" | "cockpit" | "observations" | "catalogue" | "vigilance" | "media" | "admin";
type Priority = "critique" | "haute" | "opportunite";

type Observation = {
  id: string;
  created_at: string;
  source: string;
  processing_status: string;
  raw_text_anonymized: string;
  doctor_id: string | null;
  product_id: string | null;
  product_label_ai: string | null;
  doctor_specialty: string | null;
  objection_or_need: string | null;
  competitor_mentioned: string | null;
  sentiment: string | null;
  adverse_event: boolean;
  adverse_event_excerpt: string | null;
  needs_review: boolean;
  document_image_paths: string[];
  audio_path: string | null;
  doctor: { full_name: string; specialty: string; city: string | null } | null;
  feedback_categories: { categories: { slug: string; label_fr: string } | null }[];
};

type DecisionAction = {
  id: string;
  priority: Priority;
  title: string;
  action: string;
  sources: { id: string; created_at: string; excerpt: string; doctor_id: string | null }[];
};

type Product = { id: string; brand: string; segment_name: string | null; form_hint: string | null; presentations: string[]; active: boolean };
type Alert = { id: string; status: string; created_at: string; observation: Observation | null };
type UserRow = { id: string; email: string; full_name: string; role: string; region: string | null };
type Overview = { period_start: string; total_observations: number; pillars: { concurrence: number; medecins: number; produits_sothema: number }; vigilance: number };
type AuditRow = { id: string; actor_id: string | null; entity_type?: string; entity_id?: string; action: string; changes?: unknown; feedback_id?: string; media_kind?: string; created_at: string };

const apiUrl = process.env.NEXT_PUBLIC_API_URL?.replace(/\/+$/u, "");
const navigation: { id: Section; label: string }[] = [
  { id: "overview", label: "Vue d’ensemble" },
  { id: "cockpit", label: "Cockpit décisionnel IA" },
  { id: "observations", label: "Observations terrain" },
  { id: "catalogue", label: "Référentiel Sothema" },
  { id: "vigilance", label: "Vigilance & Riposte" },
  { id: "media", label: "Médiathèque" },
  { id: "admin", label: "Exports & Admin" },
];

export function PharmaRadarPortal() {
  if (process.env.NEXT_PUBLIC_DEMO_MODE === "true") return <DemoPortal />;
  return <AuthenticatedPortal />;
}

function AuthenticatedPortal() {
  const [session, setSession] = useState<Session | null>(null);
  const [role, setRole] = useState("");
  const [section, setSection] = useState<Section>("overview");
  const [overview, setOverview] = useState<Overview | null>(null);
  const [actions, setActions] = useState<DecisionAction[]>([]);
  const [observations, setObservations] = useState<Observation[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [users, setUsers] = useState<UserRow[]>([]);
  const [audit, setAudit] = useState<AuditRow[]>([]);
  const [mediaAudit, setMediaAudit] = useState<AuditRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [updatedAt, setUpdatedAt] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loginBusy, setLoginBusy] = useState(false);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [selected, setSelected] = useState<Observation | null>(null);
  const [evidenceOpen, setEvidenceOpen] = useState<string | null>(null);
  const [correction, setCorrection] = useState({ product_id: "", objection_or_need: "", competitor_mentioned: "" });
  const [correctedCategories, setCorrectedCategories] = useState<string[]>([]);
  const [savingCorrection, setSavingCorrection] = useState(false);
  const [notice, setNotice] = useState("");
  const [mediaUrls, setMediaUrls] = useState<Record<string, string>>({});
  const mediaUrlRefs = useRef<string[]>([]);

  useEffect(() => {
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) return;
    const client = getSupabaseClient();
    void client.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: { subscription } } = client.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      if (!next) setRole("");
    });
    return () => subscription.unsubscribe();
  }, []);

  const api = useCallback(async <T,>(path: string, init: RequestInit = {}): Promise<T> => {
    if (!apiUrl) throw new Error("Configurez NEXT_PUBLIC_API_URL avec l’adresse de l’API.");
    if (!session) throw new Error("Session expirée. Reconnectez-vous.");
    const response = await fetch(`${apiUrl}${path}`, {
      ...init,
      cache: "no-store",
      headers: { authorization: `Bearer ${session.access_token}`, ...init.headers },
    });
    const body: unknown = response.headers.get("content-type")?.includes("application/json")
      ? await response.json()
      : null;
    if (!response.ok) {
      throw new Error(body && typeof body === "object" && "error" in body && typeof body.error === "string"
        ? body.error
        : "La requête a échoué.");
    }
    return body as T;
  }, [session]);

  useEffect(() => {
    if (!session) return;
    let active = true;
    void api<{ user: { role: string } }>("/api/me")
      .then(({ user }) => {
        if (!active) return;
        setRole(user.role);
        if (user.role !== "marketing" && user.role !== "admin") setError("Accès réservé au marketing et à l’administration.");
        else setError("");
      })
      .catch((loadError: unknown) => active && setError(loadError instanceof Error ? loadError.message : "Vérification du rôle impossible."));
    return () => { active = false; };
  }, [session, api]);

  const loadSection = useCallback(async (quiet = false) => {
    if (!session || (role !== "marketing" && role !== "admin")) return;
    if (!quiet) setLoading(true);
    try {
      if (section === "overview") {
        const [summary, observationResult] = await Promise.all([
          api<Overview>("/api/overview"),
          api<{ observations: Observation[] }>("/api/observations"),
        ]);
        setOverview(summary);
        setObservations(observationResult.observations);
      } else if (section === "cockpit") {
        const result = await api<{ actions: DecisionAction[] }>("/api/actions");
        setActions(result.actions);
      } else if (section === "observations" || section === "media") {
        const [result, productResult] = await Promise.all([
          api<{ observations: Observation[] }>("/api/observations"),
          section === "observations" ? api<{ products: Product[] }>("/api/products") : Promise.resolve({ products: [] }),
        ]);
        setObservations(result.observations);
        if (section === "observations") setProducts(productResult.products);
      } else if (section === "catalogue") {
        const result = await api<{ products: Product[] }>("/api/products");
        setProducts(result.products);
      } else if (section === "vigilance") {
        const [result, observationResult] = await Promise.all([
          api<{ alerts: Alert[] }>("/api/alerts"),
          api<{ observations: Observation[] }>("/api/observations"),
        ]);
        setAlerts(result.alerts);
        setObservations(observationResult.observations);
      } else {
        const [usersResult, auditResult] = await Promise.all([
          api<{ users: UserRow[] }>("/api/admin/users"),
          api<{ changes: AuditRow[]; media: AuditRow[] }>("/api/admin/audit"),
        ]);
        setUsers(usersResult.users);
        setAudit(usersResult.users.length ? auditResult.changes : []);
        setMediaAudit(auditResult.media);
      }
      setError("");
      setUpdatedAt(new Date().toLocaleTimeString("fr-FR"));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Actualisation impossible.");
    } finally {
      setLoading(false);
    }
  }, [api, role, section, session]);

  useEffect(() => {
    if (!session || (role !== "marketing" && role !== "admin")) return;
    let busy = false;
    const refresh = async () => {
      if (busy) return;
      busy = true;
      try { await loadSection(true); } finally { busy = false; }
    };
    const initialLoad = window.setTimeout(() => void loadSection(), 0);
    const interval = window.setInterval(() => void refresh(), 3000);
    return () => {
      window.clearTimeout(initialLoad);
      window.clearInterval(interval);
    };
  }, [loadSection, role, section, session]);

  useEffect(() => () => {
    mediaUrlRefs.current.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  const filteredObservations = useMemo(
    () => filterObservations(observations, search, category),
    [category, observations, search],
  );

  async function signIn(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoginBusy(true);
    setError("");
    try {
      const { error: signInError } = await getSupabaseClient().auth.signInWithPassword({ email, password });
      if (signInError) throw signInError;
    } catch (loginError) {
      setError(loginError instanceof Error ? loginError.message : "Connexion impossible.");
    } finally {
      setLoginBusy(false);
    }
  }

  async function signOut() {
    const { error: signOutError } = await getSupabaseClient().auth.signOut();
    if (signOutError) setError(signOutError.message);
  }

  function showObservation(observation: Observation) {
    setSelected(observation);
    setCorrection({
      product_id: observation.product_id ?? "",
      objection_or_need: observation.objection_or_need ?? "",
      competitor_mentioned: observation.competitor_mentioned ?? "",
    });
    setCorrectedCategories(observation.feedback_categories.map((edge) => edge.categories?.slug).filter((slug): slug is string => Boolean(slug)));
  }

  async function saveCorrection(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    setSavingCorrection(true);
    setNotice("");
    try {
      await api(`/api/observations/${selected.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ corrections: {
          product_id: correction.product_id || null,
          objection_or_need: correction.objection_or_need || null,
          competitor_mentioned: correction.competitor_mentioned || null,
          categories: correctedCategories,
        } }),
      });
      setNotice("Correction enregistrée et journalisée.");
      setSelected(null);
      await loadSection(true);
    } catch (saveError) {
      setNotice(saveError instanceof Error ? saveError.message : "Correction impossible.");
    } finally {
      setSavingCorrection(false);
    }
  }

  async function fetchMedia(observationId: string, kind: "audio" | "image", index = 0) {
    const key = `${observationId}-${kind}-${index}`;
    setError("");
    try {
      if (!apiUrl || !session) throw new Error("Session ou adresse API indisponible.");
      const response = await fetch(`${apiUrl}/api/media/${observationId}/${kind}?index=${index}`, {
        headers: { authorization: `Bearer ${session.access_token}` },
        cache: "no-store",
      });
      if (!response.ok) {
        const body = await response.json() as { error?: string };
        throw new Error(body.error ?? "Chargement du média impossible.");
      }
      const objectUrl = URL.createObjectURL(await response.blob());
      mediaUrlRefs.current.push(objectUrl);
      setMediaUrls((current) => {
        if (current[key]) URL.revokeObjectURL(current[key]);
        return { ...current, [key]: objectUrl };
      });
    } catch (mediaError) {
      setError(mediaError instanceof Error ? mediaError.message : "Chargement du média impossible.");
    }
  }

  async function exportCsv() {
    try {
      if (!apiUrl || !session) throw new Error("Session ou adresse API indisponible.");
      const response = await fetch(`${apiUrl}/api/export.csv`, { headers: { authorization: `Bearer ${session.access_token}` } });
      if (!response.ok) throw new Error("Export CSV impossible.");
      const url = URL.createObjectURL(await response.blob());
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "pharmaradar-observations.csv";
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (exportError) {
      setError(exportError instanceof Error ? exportError.message : "Export CSV impossible.");
    }
  }

  async function updateRole(userId: string, nextRole: string) {
    try {
      await api(`/api/admin/users/${userId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ role: nextRole }),
      });
      await loadSection(true);
    } catch (roleError) {
      setError(roleError instanceof Error ? roleError.message : "Modification du rôle impossible.");
    }
  }

  if (!session) {
    return (
      <main className="login-wrap">
        <section className="card login-card">
          <div className="brand">PharmaRadar<small>Sothema · marketing</small></div>
          <h1>Connexion</h1>
          <p>Accédez au cockpit des remontées terrain.</p>
          <form className="login-form" onSubmit={(event) => void signIn(event)}>
            <label>Adresse e-mail<input className="control" autoComplete="email" onChange={(event) => setEmail(event.target.value)} required type="email" value={email} /></label>
            <label>Mot de passe<input className="control" autoComplete="current-password" onChange={(event) => setPassword(event.target.value)} required type="password" value={password} /></label>
            {error ? <p className="form-error">{error}</p> : null}
            <button className="button-primary" disabled={loginBusy}>{loginBusy ? "Connexion…" : "Se connecter"}</button>
          </form>
        </section>
      </main>
    );
  }

  if (role && role !== "marketing" && role !== "admin") {
    return <main className="login-wrap"><div className="restricted">{error || "Accès réservé au marketing et à l’administration."}<p><button className="button-secondary" onClick={() => void signOut()}>Se déconnecter</button></p></div></main>;
  }

  const sectionLabel = navigation.find((item) => item.id === section)?.label ?? navigation[0].label;
  const isDemo = process.env.NEXT_PUBLIC_DEMO_MODE === "true";

  return (
    <div className="portal-shell">
      <aside className="sidebar">
        <div className="brand">PharmaRadar<small>Sothema · veille terrain</small></div>
        <nav aria-label="Navigation marketing" className="nav-list">
          {navigation.map((item) => (
            <button className={`nav-item ${section === item.id ? "active" : ""}`} key={item.id} onClick={() => setSection(item.id)}>{item.label}</button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div>{session.user.email}</div>
          <button className="table-action" onClick={() => void signOut()}>Se déconnecter</button>
        </div>
      </aside>
      <main className="main-area">
        <div className="content-wrap">
          <div className="topline">
            <h1 className="page-heading">{sectionLabel}</h1>
            <div className="top-actions">
              {isDemo ? <span className="demo-badge">DÉMO</span> : null}
              <span className="last-updated">{updatedAt ? `Actualisé ${updatedAt}` : "Actualisation automatique · 3 s"}</span>
            </div>
          </div>
          {error ? <div aria-live="polite" className="error-state">{error}</div> : null}
          {notice ? <div aria-live="polite" className="notice-state">{notice}</div> : null}
          {loading && !updatedAt ? <div className="loading-state">Chargement des données…</div> : null}
          {section === "overview" && overview ? <OverviewView data={overview} /> : null}
          {section === "cockpit" ? <CockpitView actions={actions} evidenceOpen={evidenceOpen} onEvidence={(id) => setEvidenceOpen(evidenceOpen === id ? null : id)} /> : null}
          {section === "observations" ? (
            <ObservationsView
              category={category}
              filtered={filteredObservations}
              onCategory={setCategory}
              onSearch={setSearch}
              onSelect={showObservation}
              search={search}
            />
          ) : null}
          {section === "catalogue" ? <CatalogueView products={products} /> : null}
          {section === "vigilance" ? <VigilanceView alerts={alerts} observations={observations} /> : null}
          {section === "media" ? <MediaView observations={observations} mediaUrls={mediaUrls} onLoad={fetchMedia} /> : null}
          {section === "admin" ? <AdminView audit={audit} mediaAudit={mediaAudit} onExport={() => void exportCsv()} onRole={updateRole} role={role} users={users} /> : null}
        </div>
      </main>
      {selected ? (
        <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelected(null); }}>
          <section aria-label="Détail et correction" className="card modal">
            <div className="topline">
              <h2 className="page-heading">Détail de l’observation</h2>
              <button className="button-secondary" onClick={() => setSelected(null)}>Fermer</button>
            </div>
            <p className="evidence">{selected.raw_text_anonymized || "Texte en cours de traitement."}</p>
            <form className="detail-panel card" onSubmit={(event) => void saveCorrection(event)}>
              <h3>Correction marketing</h3>
              <label>Produit Sothema
                <select className="control" onChange={(event) => setCorrection({ ...correction, product_id: event.target.value })} value={correction.product_id}>
                  <option value="">Aucun rapprochement</option>
                  {products.map((product) => <option key={product.id} value={product.id}>{product.brand}{product.segment_name ? ` — ${product.segment_name}` : ""}</option>)}
                </select>
              </label>
              <label>Besoin ou objection<textarea className="control" onChange={(event) => setCorrection({ ...correction, objection_or_need: event.target.value })} value={correction.objection_or_need} /></label>
              <label>Concurrent mentionné<input className="control" onChange={(event) => setCorrection({ ...correction, competitor_mentioned: event.target.value })} value={correction.competitor_mentioned} /></label>
              <fieldset className="category-correction">
                <legend>Catégories</legend>
                {["concurrence", "prix", "efficacite", "tolerance_securite", "demande_information", "disponibilite_logistique", "autre"].map((slug) => (
                  <label key={slug}>
                    <input checked={correctedCategories.includes(slug)} onChange={(event) => setCorrectedCategories((current) => event.target.checked ? [...current, slug] : current.filter((value) => value !== slug))} type="checkbox" value={slug} />
                    {categoryLabel(slug)}
                  </label>
                ))}
              </fieldset>
              <div className="modal-actions"><button className="button-primary" disabled={savingCorrection}>{savingCorrection ? "Enregistrement…" : "Enregistrer la correction"}</button></div>
            </form>
          </section>
        </div>
      ) : null}
    </div>
  );
}

function OverviewView({ data }: { data: Overview }) {
  return (
    <>
      <span className="section-title">Indicateurs des 30 derniers jours</span>
      <div className="metric-grid" style={{ marginTop: 13 }}>
        <Metric label="Observations" value={data.total_observations} />
        <Metric label="Concurrence" value={data.pillars.concurrence} />
        <Metric label="Médecins concernés" value={data.pillars.medecins} />
        <Metric label="Produits Sothema" value={data.pillars.produits_sothema} />
      </div>
      <div className="pillars">
        <div className="card pillar"><span className="strong-label">01 · CONCURRENCE</span><h3>Veille concurrentielle</h3><p>{data.pillars.concurrence} observation(s) catégorisée(s) dans les données.</p></div>
        <div className="card pillar"><span className="strong-label">02 · MÉDECINS</span><h3>Visites et besoins</h3><p>{data.pillars.medecins} observation(s) rattachée(s) à un médecin.</p></div>
        <div className="card pillar"><span className="strong-label">03 · PRODUITS SOTHEMA</span><h3>Catalogue et rapprochements</h3><p>{data.pillars.produits_sothema} observation(s) rapprochée(s) d’un produit.</p></div>
      </div>
      <div className="card metric-card" style={{ marginTop: 15 }}>
        <span className="section-title">Vigilance produit</span>
        <div className="metric-value">{data.vigilance}</div>
        <p className="metric-note">Signal(aux) d’événement indésirable enregistré(s) par la plateforme.</p>
      </div>
    </>
  );
}

function Metric({ label, value }: { label: string; value: number }) {
  return <div className="card metric-card"><div className="metric-label">{label}</div><div className="metric-value">{value.toLocaleString("fr-FR")}</div><div className="metric-note">Source : base PharmaRadar</div></div>;
}

function CockpitView({ actions, evidenceOpen, onEvidence }: { actions: DecisionAction[]; evidenceOpen: string | null; onEvidence: (id: string) => void }) {
  const buckets: { id: Priority; label: string }[] = [
    { id: "critique", label: "Critique" },
    { id: "haute", label: "Haute" },
    { id: "opportunite", label: "Opportunité" },
  ];
  if (!actions.length) return <EmptyState text="Aucune action prioritaire issue des observations disponibles." />;
  return <div className="list-grid">
    {buckets.map((bucket) => actions.filter((action) => action.priority === bucket.id).map((action) => (
      <article className="card action-card" key={action.id}>
        <div className="action-top"><span className={`priority ${action.priority}`}>{bucket.label}</span><span className="section-title">{action.sources.length} preuve(s)</span></div>
        <h3>{action.title}</h3>
        <p>{action.action}</p>
        <div style={{ marginTop: 12 }}><button className="evidence-toggle" onClick={() => onEvidence(action.id)}>Voir les preuves</button></div>
        {evidenceOpen === action.id ? <div className="evidence-list">{action.sources.map((source) => <div className="evidence" key={source.id}><strong>Observation {source.id.slice(0, 8)} · {new Date(source.created_at).toLocaleString("fr-FR")}</strong><br />{source.excerpt || "Texte anonymisé non disponible."}</div>)}</div> : null}
      </article>
    )))}
  </div>;
}

function ObservationsView({ category, filtered, onCategory, onSearch, onSelect, search }: {
  category: string; filtered: Observation[]; onCategory: (value: string) => void;
  onSearch: (value: string) => void; onSelect: (observation: Observation) => void; search: string;
}) {
  return <>
    <div className="filters">
      <input aria-label="Filtrer les observations" className="control" onChange={(event) => onSearch(event.target.value)} placeholder="Rechercher…" value={search} />
      <select aria-label="Filtrer par catégorie" className="control" onChange={(event) => onCategory(event.target.value)} value={category}>
        <option value="">Toutes les catégories</option>
        <option value="concurrence">Concurrence</option>
        <option value="prix">Prix</option>
        <option value="efficacite">Efficacité</option>
        <option value="demande_information">Demande d’information</option>
        <option value="tolerance_securite">Tolérance et sécurité</option>
      </select>
      <span className="section-title">{filtered.length} observation(s)</span>
    </div>
    {!filtered.length ? <EmptyState text="Aucune observation ne correspond aux filtres." /> : (
      <div className="card table-wrap"><table><thead><tr><th>Date</th><th>Médecin</th><th>Observation</th><th>Catégories</th><th>État</th><th></th></tr></thead><tbody>
        {filtered.map((item) => <tr key={item.id}>
          <td>{new Date(item.created_at).toLocaleString("fr-FR")}</td>
          <td>{item.doctor?.full_name ?? "Sans rattachement"}</td>
          <td>{item.objection_or_need ?? item.raw_text_anonymized ?? "En cours"}</td>
          <td>{item.feedback_categories.map((edge) => edge.categories?.label_fr).filter(Boolean).join(", ") || "En cours"}</td>
          <td>{item.processing_status === "completed" ? item.needs_review ? "À vérifier" : "Classée" : item.processing_status === "error" ? "Erreur" : "En cours"}</td>
          <td><button className="table-action" onClick={() => onSelect(item)}>Détail</button></td>
        </tr>)}
      </tbody></table></div>
    )}
  </>;
}

function CatalogueView({ products }: { products: Product[] }) {
  if (!products.length) return <EmptyState text="Aucun produit actif dans le référentiel." />;
  return <div className="product-grid">{products.map((product) => (
    <article className="card product-card" key={product.id}>
      <h3>{product.brand}</h3><p>{product.segment_name ?? "Segment non renseigné"}</p>
      {product.form_hint ? <p>{product.form_hint}</p> : null}
      {product.presentations?.length ? <p>{product.presentations.join(" · ")}</p> : null}
      <span className="section-title" style={{ marginTop: 11 }}>Rapprochement à vérifier dans les observations</span>
    </article>
  ))}</div>;
}

function VigilanceView({ alerts, observations }: { alerts: Alert[]; observations: Observation[] }) {
  const competitorSignals = observations.filter((item) => item.competitor_mentioned);
  return <div className="list-grid">
    <span className="section-title">Alertes produit · {alerts.length}</span>
    {!alerts.length ? <EmptyState text="Aucune alerte produit enregistrée." /> : alerts.map((alert) => (
      <article className="card signal-card" key={alert.id}>
        <div className="action-top"><span className="priority critique">Vigilance</span><span>{new Date(alert.created_at).toLocaleString("fr-FR")}</span></div>
        <h3>{alert.observation?.product_label_ai ?? "Produit non rapproché"} · {alert.status === "open" ? "Ouverte" : "Traitée"}</h3>
        <p>{alert.observation?.adverse_event_excerpt ?? alert.observation?.raw_text_anonymized ?? "Preuve non disponible."}</p>
      </article>
    ))}
    <span className="section-title">Signaux concurrents · {competitorSignals.length}</span>
    {!competitorSignals.length ? <EmptyState text="Aucun signal concurrent identifié." /> : competitorSignals.map((item) => (
      <article className="card signal-card" key={item.id}>
        <div className="action-top"><span className="priority haute">Concurrence</span><span>{new Date(item.created_at).toLocaleString("fr-FR")}</span></div>
        <h3>{item.competitor_mentioned}</h3><p>{item.raw_text_anonymized}</p>
      </article>
    ))}
  </div>;
}

function MediaView({ observations, mediaUrls, onLoad }: {
  observations: Observation[]; mediaUrls: Record<string, string>;
  onLoad: (id: string, kind: "audio" | "image", index?: number) => void;
}) {
  const items = observations.filter((item) => item.audio_path || item.document_image_paths?.length);
  if (!items.length) return <EmptyState text="Aucun média conservé pour les observations disponibles." />;
  return <div className="media-grid">{items.flatMap((item) => [
    ...(item.audio_path ? [<article className="card media-card" key={`${item.id}-audio`}>
      <span className="section-title">Note vocale</span><p>{new Date(item.created_at).toLocaleString("fr-FR")}</p>
      {mediaUrls[`${item.id}-audio-0`] ? <audio controls src={mediaUrls[`${item.id}-audio-0`]} /> : <button className="button-secondary" onClick={() => onLoad(item.id, "audio")}>Écouter · accès journalisé</button>}
    </article>] : []),
    ...(item.document_image_paths ?? []).map((_path, index) => {
      const key = `${item.id}-image-${index}`;
      return <article className="card media-card" key={key}>
        <span className="section-title">Photo de remontée</span><p>{new Date(item.created_at).toLocaleString("fr-FR")}</p>
        {mediaUrls[key] ? <Image alt="Photo liée à une observation terrain" height={220} src={mediaUrls[key]} unoptimized width={320} /> : <button className="button-secondary" onClick={() => onLoad(item.id, "image", index)}>Ouvrir · accès journalisé</button>}
      </article>;
    }),
  ])}</div>;
}

function AdminView({ audit, mediaAudit, onExport, onRole, role, users }: {
  audit: AuditRow[]; mediaAudit: AuditRow[]; onExport: () => void;
  onRole: (id: string, role: string) => void; role: string; users: UserRow[];
}) {
  return <div className="list-grid">
    <div className="card metric-card">
      <span className="section-title">Export terrain</span><p>Le fichier contient les observations disponibles en base, avec les catégories en français.</p>
      <button className="button-primary" onClick={onExport}>Exporter en CSV</button>
    </div>
    <span className="section-title">Utilisateurs et rôles</span>
    {!users.length ? <EmptyState text="Aucun utilisateur disponible." /> : <div className="card table-wrap"><table><thead><tr><th>Utilisateur</th><th>Région</th><th>Rôle</th></tr></thead><tbody>{users.map((user) => <tr key={user.id}>
      <td>{user.full_name}<br /><small>{user.email}</small></td><td>{user.region ?? "Non renseignée"}</td><td>
        <select aria-label={`Rôle de ${user.email}`} className="control" disabled={role !== "admin"} onChange={(event) => onRole(user.id, event.target.value)} value={user.role}>
          <option value="msr">Délégué</option><option value="marketing">Marketing</option><option value="admin">Administrateur</option>
        </select>
      </td>
    </tr>)}</tbody></table></div>}
    <span className="section-title">Journal des corrections et accès · {audit.length + mediaAudit.length}</span>
    <div className="card table-wrap"><table><thead><tr><th>Date</th><th>Type</th><th>Événement</th><th>Référence</th></tr></thead><tbody>
      {[...audit.map((row) => ({ ...row, type: "Modification" })), ...mediaAudit.map((row) => ({ ...row, type: "Accès média" }))].sort((a, b) => b.created_at.localeCompare(a.created_at)).map((row) => (
        <tr key={`${row.type}-${row.id}`}><td>{new Date(row.created_at).toLocaleString("fr-FR")}</td><td>{row.type}</td><td>{row.action}{row.media_kind ? ` · ${row.media_kind}` : ""}</td><td>{row.entity_id ?? row.feedback_id ?? "—"}</td></tr>
      ))}
    </tbody></table></div>
  </div>;
}

function EmptyState({ text }: { text: string }) {
  return <div className="empty-state">{text}</div>;
}

function categoryLabel(slug: string) {
  const labels: Record<string, string> = {
    concurrence: "Concurrence",
    prix: "Prix",
    efficacite: "Efficacité",
    tolerance_securite: "Tolérance et sécurité",
    demande_information: "Demande d’information",
    disponibilite_logistique: "Disponibilité et logistique",
    autre: "Autre",
  };
  return labels[slug] ?? slug;
}
