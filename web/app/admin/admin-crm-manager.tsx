"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { fr } from "@/lib/i18n";

type Territory = { id: string; name: string; kind: "city" | "region"; parent_id: string | null };
type Doctor = {
  id: string;
  full_name: string;
  specialty: string;
  city: string | null;
  territory_id: string | null;
  sector: "public" | "private" | "mixed" | null;
  priority: "A" | "B" | "C";
  is_active: boolean;
  external_ref: string | null;
};
type Msr = {
  id: string;
  full_name: string;
  email: string;
  manager_id: string | null;
  territory_id: string | null;
};
type Manager = { id: string; full_name: string; territory_id: string | null };
type Portfolio = {
  msr_id: string;
  doctor_id: string;
  visit_frequency_days: number | null;
};
type CsvReport = {
  created: number;
  updated: number;
  rejected: number;
  rows: { line: number; status: "created" | "updated" | "rejected"; reason?: string }[];
};
type Tab = "territories" | "doctors" | "assignments" | "import";
type DoctorForm = {
  id: string;
  full_name: string;
  specialty: string;
  city: string;
  territory_id: string;
  sector: string;
  priority: "A" | "B" | "C";
  is_active: boolean;
  external_ref: string;
};

const blankDoctor: DoctorForm = {
  id: "",
  full_name: "",
  specialty: "",
  city: "",
  territory_id: "",
  sector: "",
  priority: "B" as const,
  is_active: true,
  external_ref: "",
};

export function AdminCrmManager({
  territories,
  doctors,
  msrs,
  managers,
  portfolios,
}: {
  territories: Territory[];
  doctors: Doctor[];
  msrs: Msr[];
  managers: Manager[];
  portfolios: Portfolio[];
}) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("territories");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [territoryId, setTerritoryId] = useState("");
  const [territoryName, setTerritoryName] = useState("");
  const [territoryKind, setTerritoryKind] = useState<"city" | "region">("city");
  const [parentId, setParentId] = useState("");
  const [doctor, setDoctor] = useState<DoctorForm>(blankDoctor);
  const [assignmentMsr, setAssignmentMsr] = useState(msrs[0]?.id ?? "");
  const [assignmentManager, setAssignmentManager] = useState(managers[0]?.id ?? "");
  const [assignmentTerritory, setAssignmentTerritory] = useState(territories[0]?.id ?? "");
  const [portfolioMsr, setPortfolioMsr] = useState(msrs[0]?.id ?? "");
  const [portfolioDoctors, setPortfolioDoctors] = useState<string[]>([]);
  const [visitFrequency, setVisitFrequency] = useState("");
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [importKind, setImportKind] = useState<"doctors" | "portfolios">("doctors");
  const [csvReport, setCsvReport] = useState<CsvReport | null>(null);

  async function submit(payload: Record<string, unknown>) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/admin/crm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) {
        setError(result.error ?? fr.app.crmSaveError);
        return false;
      }
      setMessage(fr.app.crmSaved);
      router.refresh();
      return true;
    } catch (requestError) {
      console.error("Enregistrement CRM impossible.", requestError);
      setError(fr.app.crmSaveError);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function saveTerritory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const saved = await submit({
      action: "territory.save",
      ...(territoryId ? { id: territoryId } : {}),
      name: territoryName,
      kind: territoryKind,
      parent_id: parentId || null,
    });
    if (saved) {
      setTerritoryId("");
      setTerritoryName("");
      setTerritoryKind("city");
      setParentId("");
    }
  }

  async function saveDoctor(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const saved = await submit({
      action: "doctor.save",
      ...(doctor.id ? { id: doctor.id } : {}),
      full_name: doctor.full_name,
      specialty: doctor.specialty,
      city: doctor.city || null,
      territory_id: doctor.territory_id || null,
      sector: doctor.sector || null,
      priority: doctor.priority,
      external_ref: doctor.external_ref || null,
      is_active: doctor.is_active,
    });
    if (saved) setDoctor(blankDoctor);
  }

  async function saveHierarchy(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await submit({
      action: "profile.assign",
      msr_id: assignmentMsr,
      manager_id: assignmentManager,
      territory_id: assignmentTerritory,
    });
  }

  async function assignPortfolio(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const frequency = visitFrequency.trim() ? Number(visitFrequency) : null;
    if (!portfolioMsr || portfolioDoctors.length === 0 || (frequency !== null && (!Number.isInteger(frequency) || frequency <= 0))) {
      setError(fr.app.adminInputHint);
      return;
    }
    const saved = await submit({
      action: "portfolio.assign",
      msr_id: portfolioMsr,
      doctor_ids: portfolioDoctors,
      visit_frequency_days: frequency,
    });
    if (saved) {
      setPortfolioDoctors([]);
      setVisitFrequency("");
    }
  }

  async function importCsv(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!csvFile) {
      setError(fr.app.csvChooseFile);
      return;
    }
    setBusy(true);
    setError("");
    setMessage("");
    setCsvReport(null);
    try {
      const response = await fetch("/api/admin/crm/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: importKind, csv: await csvFile.text() }),
      });
      const result = await response.json() as CsvReport & { error?: string };
      if (!response.ok) {
        setError(result.error ?? fr.app.csvUploadError);
        return;
      }
      setCsvReport(result);
      setMessage(fr.app.crmSaved);
      router.refresh();
    } catch (requestError) {
      console.error("Import CSV impossible.", requestError);
      setError(fr.app.csvUploadError);
    } finally {
      setBusy(false);
    }
  }

  const tabs: { id: Tab; label: string }[] = [
    { id: "territories", label: fr.app.territoriesAdminTitle },
    { id: "doctors", label: fr.app.doctorsAdminTitle },
    { id: "assignments", label: fr.app.assignmentsAdminTitle },
    { id: "import", label: fr.app.csvImportTitle },
  ];

  return (
    <section className="mt-8">
      <nav aria-label={fr.app.adminTitle} className="mb-5 flex flex-wrap gap-2">
        {tabs.map((item) => (
          <button
            aria-pressed={tab === item.id}
            className={`min-h-11 rounded-xl px-4 text-sm font-semibold ${
              tab === item.id ? "bg-teal-800 text-white" : "border border-slate-300 bg-white text-slate-700"
            }`}
            key={item.id}
            onClick={() => setTab(item.id)}
            type="button"
          >
            {item.label}
          </button>
        ))}
      </nav>
      {message && <p aria-live="polite" className="mb-3 text-sm font-medium text-emerald-800">{message}</p>}
      {error && <p aria-live="polite" className="mb-3 text-sm font-medium text-rose-700">{error}</p>}

      {tab === "territories" && (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,0.8fr)]">
          <form className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5" onSubmit={saveTerritory}>
            <h2 className="text-lg font-semibold text-slate-900">{fr.app.territoriesAdminTitle}</h2>
            <TextInput label={fr.app.territoryName} onChange={setTerritoryName} value={territoryName} />
            <label className="block text-sm font-medium text-slate-700">
              {fr.app.territoryKind}
              <select className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3" onChange={(event) => setTerritoryKind(event.target.value as "city" | "region")} value={territoryKind}>
                <option value="city">{fr.app.territoryCity}</option>
                <option value="region">{fr.app.territoryRegion}</option>
              </select>
            </label>
            <label className="block text-sm font-medium text-slate-700">
              {fr.app.parentTerritory}
              <select className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3" onChange={(event) => setParentId(event.target.value)} value={parentId}>
                <option value="">{fr.app.noParentTerritory}</option>
                {territories.filter((item) => item.id !== territoryId).map((item) => (
                  <option key={item.id} value={item.id}>{item.name}</option>
                ))}
              </select>
            </label>
            <button className="min-h-11 rounded-lg bg-teal-800 px-4 font-semibold text-white disabled:opacity-50" disabled={busy} type="submit">
              {territoryId ? fr.app.crmSave : fr.app.crmCreateTerritory}
            </button>
          </form>
          <ul className="space-y-2">
            {territories.length ? territories.map((item) => (
              <li className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3" key={item.id}>
                <div>
                  <p className="font-semibold text-slate-900">{item.name}</p>
                  <p className="text-xs text-slate-500">{item.kind === "city" ? fr.app.territoryCity : fr.app.territoryRegion}</p>
                </div>
                <div className="flex gap-2">
                  <button className="min-h-10 rounded-lg border border-slate-300 px-3 text-sm" onClick={() => {
                    setTerritoryId(item.id);
                    setTerritoryName(item.name);
                    setTerritoryKind(item.kind);
                    setParentId(item.parent_id ?? "");
                  }} type="button">{fr.app.doctorEdit}</button>
                  <button className="min-h-10 rounded-lg border border-rose-200 px-3 text-sm text-rose-800" disabled={busy} onClick={() => void submit({ action: "territory.delete", id: item.id })} type="button">
                    {fr.app.crmDeleteTerritory}
                  </button>
                </div>
              </li>
            )) : <li className="rounded-xl border border-dashed p-5 text-sm text-slate-500">{fr.app.noTerritoriesAdmin}</li>}
          </ul>
        </div>
      )}

      {tab === "doctors" && (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
          <form className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5" onSubmit={saveDoctor}>
            <h2 className="text-lg font-semibold text-slate-900">{doctor.id ? fr.app.doctorUpdate : fr.app.doctorCreate}</h2>
            <TextInput label={fr.app.doctorFullName} onChange={(value) => setDoctor({ ...doctor, full_name: value })} value={doctor.full_name} />
            <TextInput label={fr.app.doctorSpecialty} onChange={(value) => setDoctor({ ...doctor, specialty: value })} value={doctor.specialty} />
            <TextInput label={fr.app.doctorCity} onChange={(value) => setDoctor({ ...doctor, city: value })} value={doctor.city} />
            <TextInput label={fr.app.doctorExternalRef} onChange={(value) => setDoctor({ ...doctor, external_ref: value })} value={doctor.external_ref} />
            <SelectInput label={fr.app.territoryLabel} onChange={(value) => setDoctor({ ...doctor, territory_id: value })} value={doctor.territory_id}>
              <option value="">{fr.app.filterAll}</option>
              {territories.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </SelectInput>
            <SelectInput label={fr.app.doctorSector} onChange={(value) => setDoctor({ ...doctor, sector: value })} value={doctor.sector}>
              <option value="">{fr.app.doctorSectorNone}</option>
              <option value="public">{fr.app.doctorSectorPublic}</option>
              <option value="private">{fr.app.doctorSectorPrivate}</option>
              <option value="mixed">{fr.app.doctorSectorMixed}</option>
            </SelectInput>
            <SelectInput label={fr.app.doctorPriority} onChange={(value) => setDoctor({ ...doctor, priority: value as "A" | "B" | "C" })} value={doctor.priority}>
              <option value="A">{fr.app.priorityA}</option>
              <option value="B">{fr.app.priorityB}</option>
              <option value="C">{fr.app.priorityC}</option>
            </SelectInput>
            <label className="flex min-h-10 items-center gap-2 text-sm text-slate-700">
              <input checked={doctor.is_active} onChange={(event) => setDoctor({ ...doctor, is_active: event.target.checked })} type="checkbox" />
              {fr.app.doctorActive}
            </label>
            <button className="min-h-11 rounded-lg bg-teal-800 px-4 font-semibold text-white disabled:opacity-50" disabled={busy} type="submit">
              {doctor.id ? fr.app.doctorUpdate : fr.app.doctorCreate}
            </button>
          </form>
          <ul className="max-h-[42rem] space-y-2 overflow-y-auto">
            {doctors.length ? doctors.map((item) => (
              <li className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3" key={item.id}>
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900">{item.full_name}</p>
                  <p className="text-sm text-slate-600">{item.specialty}{item.city ? ` · ${item.city}` : ""}</p>
                  <p className="mt-1 text-xs text-slate-500">
                    {item.external_ref ?? fr.app.unknownValue} · {item.is_active ? fr.app.doctorActive : fr.app.doctorInactive}
                  </p>
                </div>
                <div className="flex shrink-0 gap-2">
                  <button className="min-h-10 rounded-lg border border-slate-300 px-3 text-sm" onClick={() => setDoctor({
                    ...item,
                    city: item.city ?? "",
                    territory_id: item.territory_id ?? "",
                    sector: item.sector ?? "",
                    external_ref: item.external_ref ?? "",
                  })} type="button">{fr.app.doctorEdit}</button>
                  {item.is_active && (
                    <button className="min-h-10 rounded-lg border border-rose-200 px-3 text-sm text-rose-800" disabled={busy} onClick={() => void submit({ action: "doctor.deactivate", id: item.id })} type="button">
                      {fr.app.doctorDeactivate}
                    </button>
                  )}
                </div>
              </li>
            )) : <li className="rounded-xl border border-dashed p-5 text-sm text-slate-500">{fr.app.noDoctorsAdmin}</li>}
          </ul>
        </div>
      )}

      {tab === "assignments" && (
        <div className="grid gap-5 lg:grid-cols-2">
          <form className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5" onSubmit={saveHierarchy}>
            <h2 className="text-lg font-semibold text-slate-900">{fr.app.assignmentsAdminTitle}</h2>
            <SelectInput label={fr.app.assignmentMsr} onChange={setAssignmentMsr} value={assignmentMsr}>
              {msrs.map((item) => <option key={item.id} value={item.id}>{item.full_name} · {item.email}</option>)}
            </SelectInput>
            <SelectInput label={fr.app.assignmentManager} onChange={setAssignmentManager} value={assignmentManager}>
              {managers.map((item) => <option key={item.id} value={item.id}>{item.full_name}</option>)}
            </SelectInput>
            <SelectInput label={fr.app.assignmentTerritory} onChange={setAssignmentTerritory} value={assignmentTerritory}>
              {territories.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </SelectInput>
            <button className="min-h-11 rounded-lg bg-teal-800 px-4 font-semibold text-white disabled:opacity-50" disabled={busy} type="submit">
              {fr.app.assignmentSave}
            </button>
          </form>
          <form className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5" onSubmit={assignPortfolio}>
            <h2 className="text-lg font-semibold text-slate-900">{fr.app.portfolioDoctors}</h2>
            <SelectInput label={fr.app.assignmentMsr} onChange={setPortfolioMsr} value={portfolioMsr}>
              {msrs.map((item) => <option key={item.id} value={item.id}>{item.full_name}</option>)}
            </SelectInput>
            <label className="block text-sm font-medium text-slate-700">
              {fr.app.portfolioDoctors}
              <select className="mt-1 min-h-48 w-full rounded-lg border border-slate-300 p-2" multiple onChange={(event) => setPortfolioDoctors(Array.from(event.target.selectedOptions, (option) => option.value))} value={portfolioDoctors}>
                {doctors.filter((item) => item.is_active).map((item) => (
                  <option key={item.id} value={item.id}>{item.full_name} · {item.specialty}</option>
                ))}
              </select>
            </label>
            <TextInput label={fr.app.portfolioFrequency} onChange={setVisitFrequency} type="number" value={visitFrequency} />
            <button className="min-h-11 rounded-lg bg-teal-800 px-4 font-semibold text-white disabled:opacity-50" disabled={busy} type="submit">
              {fr.app.portfolioAssign}
            </button>
          </form>
          <section className="lg:col-span-2">
            <h2 className="mb-3 text-lg font-semibold text-slate-900">{fr.app.portfolioDoctors}</h2>
            {portfolios.length ? (
              <ul className="grid gap-2 sm:grid-cols-2">
                {portfolios.map((assignment) => {
                  const msr = msrs.find((item) => item.id === assignment.msr_id);
                  const assignedDoctor = doctors.find((item) => item.id === assignment.doctor_id);
                  if (!msr || !assignedDoctor) return null;
                  return (
                    <li className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-3" key={`${assignment.msr_id}:${assignment.doctor_id}`}>
                      <p className="min-w-0 text-sm">
                        <span className="block truncate font-semibold text-slate-900">{assignedDoctor.full_name}</span>
                        <span className="block truncate text-slate-500">{msr.full_name} · {assignment.visit_frequency_days ?? "—"} {fr.app.visitDays}</span>
                      </p>
                      <button className="min-h-10 shrink-0 rounded-lg border border-rose-200 px-3 text-sm text-rose-800" disabled={busy} onClick={() => void submit({ action: "portfolio.remove", msr_id: assignment.msr_id, doctor_id: assignment.doctor_id })} type="button">
                        {fr.app.portfolioRemove}
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : <p className="rounded-xl border border-dashed p-5 text-sm text-slate-500">{fr.app.noPortfoliosAdmin}</p>}
          </section>
        </div>
      )}

      {tab === "import" && (
        <form className="max-w-2xl space-y-4 rounded-2xl border border-slate-200 bg-white p-5" onSubmit={importCsv}>
          <h2 className="text-lg font-semibold text-slate-900">{fr.app.csvImportTitle}</h2>
          <SelectInput label={fr.app.csvImportTitle} onChange={(value) => setImportKind(value as "doctors" | "portfolios")} value={importKind}>
            <option value="doctors">{fr.app.importDoctorsCsv}</option>
            <option value="portfolios">{fr.app.importPortfoliosCsv}</option>
          </SelectInput>
          <label className="block text-sm font-medium text-slate-700">
            {fr.app.csvChooseFile}
            <input accept=".csv,text/csv" className="mt-1 block min-h-11 w-full rounded-lg border border-slate-300 p-2 text-sm" onChange={(event) => setCsvFile(event.target.files?.[0] ?? null)} type="file" />
          </label>
          <button className="min-h-11 rounded-lg bg-teal-800 px-4 font-semibold text-white disabled:opacity-50" disabled={busy || !csvFile} type="submit">
            {busy ? fr.app.sending : importKind === "doctors" ? fr.app.importDoctorsCsv : fr.app.importPortfoliosCsv}
          </button>
          {csvReport && (
            <section aria-live="polite" className="rounded-xl bg-slate-50 p-4">
              <h3 className="font-semibold text-slate-900">{fr.app.csvReport}</h3>
              <p className="mt-1 text-sm text-slate-700">
                {csvReport.created} {fr.app.csvCreated} · {csvReport.updated} {fr.app.csvUpdated} · {csvReport.rejected} {fr.app.csvRejected}
              </p>
              {csvReport.rows.some((row) => row.status === "rejected") && (
                <ul className="mt-3 max-h-56 space-y-1 overflow-y-auto text-sm text-rose-800">
                  {csvReport.rows.filter((row) => row.status === "rejected").map((row) => (
                    <li key={row.line}>{fr.app.csvLine} {row.line}: {row.reason}</li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </form>
      )}
    </section>
  );
}

function TextInput({
  label,
  onChange,
  value,
  type = "text",
}: {
  label: string;
  onChange: (value: string) => void;
  value: string;
  type?: string;
}) {
  return (
    <label className="block text-sm font-medium text-slate-700">
      {label}
      <input className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3" onChange={(event) => onChange(event.target.value)} type={type} value={value} />
    </label>
  );
}

function SelectInput({
  children,
  label,
  onChange,
  value,
}: {
  children: React.ReactNode;
  label: string;
  onChange: (value: string) => void;
  value: string;
}) {
  return (
    <label className="block text-sm font-medium text-slate-700">
      {label}
      <select className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3" onChange={(event) => onChange(event.target.value)} value={value}>
        {children}
      </select>
    </label>
  );
}
