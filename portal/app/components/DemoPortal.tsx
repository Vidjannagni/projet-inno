"use client";

import { useMemo, useState } from "react";

type DemoSection = "overview" | "cockpit" | "observations" | "catalogue" | "vigilance" | "media" | "admin";

type DemoObservation = {
  id: string;
  date: string;
  source: string;
  doctor: string;
  category: string;
  product: string;
  text: string;
};

const navigation: { id: DemoSection; label: string }[] = [
  { id: "overview", label: "Vue d’ensemble" },
  { id: "cockpit", label: "Cockpit décisionnel IA" },
  { id: "observations", label: "Observations terrain" },
  { id: "catalogue", label: "Référentiel Sothema" },
  { id: "vigilance", label: "Vigilance & Riposte" },
  { id: "media", label: "Médiathèque" },
  { id: "admin", label: "Exports & Admin" },
];

const observations: DemoObservation[] = [
  {
    id: "OBS-DÉMO-01",
    date: "05/12/2026",
    source: "Note vocale",
    doctor: "Dr Exemple",
    category: "Concurrence",
    product: "—",
    text: "Exemple fictif : un concurrent propose une formation à un médecin.",
  },
  {
    id: "OBS-DÉMO-02",
    date: "04/12/2026",
    source: "Texte",
    doctor: "Sans rattachement",
    category: "Produits Sothema",
    product: "Produit démo",
    text: "Exemple fictif de retour sur la disponibilité d’un produit.",
  },
];

const headingBySection = new Map(navigation.map((item) => [item.id, item.label]));

export function DemoPortal() {
  const [section, setSection] = useState<DemoSection>("overview");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [evidenceOpen, setEvidenceOpen] = useState(false);
  const [selected, setSelected] = useState<DemoObservation | null>(null);
  const filtered = useMemo(() => observations.filter((item) => {
    const query = search.trim().toLocaleLowerCase("fr");
    const matchesText = !query || `${item.text} ${item.doctor} ${item.product}`.toLocaleLowerCase("fr").includes(query);
    return matchesText && (!category || item.category === category);
  }), [category, search]);

  return (
    <div className="portal-shell">
      <aside className="sidebar">
        <div className="brand">PharmaRadar<small>Sothema · veille terrain</small></div>
        <nav aria-label="Navigation marketing" className="nav-list">
          {navigation.map((item) => (
            <button className={`nav-item ${section === item.id ? "active" : ""}`} key={item.id} onClick={() => setSection(item.id)}>{item.label}</button>
          ))}
        </nav>
        <div className="sidebar-bottom">Mode Démo · lecture seule<br />Données fictives, aucune connexion Supabase</div>
      </aside>
      <main className="main-area">
        <div className="content-wrap">
          <div className="topline">
            <h1 className="page-heading">{headingBySection.get(section)}</h1>
            <span className="demo-badge">DÉMO · FICTIF</span>
          </div>
          <p className="notice-state">Aperçu public en lecture seule. Toutes les observations et valeurs affichées ci-dessous sont fictives.</p>
          {section === "overview" ? <OverviewDemo /> : null}
          {section === "cockpit" ? (
            <section className="card action-card">
              <div className="action-top"><span className="priority haute">Haute · Démo</span><span className="strong-label">Action fictive</span></div>
              <h3>Préparer une réponse à la proposition de formation concurrente</h3>
              <p>Exemple de suggestion non médicale, à vérifier par l’équipe marketing.</p>
              <button className="evidence-toggle" onClick={() => setEvidenceOpen((value) => !value)}>{evidenceOpen ? "Masquer les preuves" : "Voir les preuves"}</button>
              {evidenceOpen ? <div className="evidence-list"><div className="evidence"><strong>OBS-DÉMO-01 · {observations[0].doctor}</strong><br />{observations[0].text}</div></div> : null}
            </section>
          ) : null}
          {section === "observations" ? (
            <>
              <div className="filters">
                <input aria-label="Rechercher dans les observations Démo" className="control" onChange={(event) => setSearch(event.target.value)} placeholder="Rechercher" value={search} />
                <select aria-label="Filtrer par catégorie" className="control" onChange={(event) => setCategory(event.target.value)} value={category}>
                  <option value="">Toutes les catégories</option><option>Concurrence</option><option>Produits Sothema</option>
                </select>
              </div>
              <div className="card table-wrap"><table>
                <thead><tr><th>Observation</th><th>Date</th><th>Source</th><th>Médecin</th><th>Catégorie</th><th>Détail</th></tr></thead>
                <tbody>{filtered.map((item) => <tr key={item.id}><td>{item.text}</td><td>{item.date}</td><td>{item.source}</td><td>{item.doctor}</td><td>{item.category}</td><td><button className="table-action" onClick={() => setSelected(item)}>Ouvrir</button></td></tr>)}</tbody>
              </table>{filtered.length === 0 ? <div className="empty-state">Aucune observation fictive ne correspond au filtre.</div> : null}</div>
              {selected ? <section className="card detail-panel"><h2>{selected.id} · Détail fictif</h2><p>{selected.text}</p><p>Produit : {selected.product} · Catégorie : {selected.category}</p><button className="button-secondary" onClick={() => setSelected(null)}>Fermer</button></section> : null}
            </>
          ) : null}
          {section === "catalogue" ? <div className="card empty-state"><h2>Référentiel Sothema</h2><p>Le catalogue réel est chargé uniquement depuis l’API authentifiée. Cet aperçu public n’en expose pas le contenu.</p></div> : null}
          {section === "vigilance" ? <div className="card signal-card"><span className="strong-label">Démo · signal fictif</span><h3>Exemple de signal concurrent</h3><p>Ce signal est inventé pour illustrer la présentation. Il ne correspond à aucun produit ni événement réel.</p></div> : null}
          {section === "media" ? <div className="card empty-state"><h2>Médiathèque Démo</h2><p>Aucun média réel n’est accessible dans le mode public.</p></div> : null}
          {section === "admin" ? <div className="card empty-state"><h2>Administration en lecture seule</h2><p>Les utilisateurs, rôles, journaux et exports réels restent accessibles uniquement après authentification.</p></div> : null}
        </div>
      </main>
    </div>
  );
}

function OverviewDemo() {
  return (
    <>
      <div className="metric-grid">
        <Metric label="Observations · Démo" value="2" />
        <Metric label="Signaux concurrence · Démo" value="1" />
        <Metric label="Médecins fictifs · Démo" value="1" />
        <Metric label="Signaux vigilance · Démo" value="0" />
      </div>
      <div className="pillars">
        {["Concurrence", "Médecins", "Produits Sothema"].map((label, index) => (
          <article className="card pillar" key={label}><h3>{label}</h3><p>{index === 0 ? "1 signal fictif" : "Exemple de pilier de veille"}</p><span className="demo-badge">Démo</span></article>
        ))}
      </div>
    </>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return <article className="card metric-card"><div className="metric-label">{label}</div><div className="metric-value">{value}</div><div className="metric-note">Valeur fictive</div></article>;
}
