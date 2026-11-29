"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { fr } from "@/lib/i18n";

export type PharmacovigilanceAlert = {
  id: string;
  status: "open" | "treated";
  created_at: string;
  treated_at: string | null;
  feedback: {
    id: string;
    region: string | null;
    product_label_ai: string | null;
    segment: { name: string } | { name: string }[] | null;
    adverse_event_excerpt: string | null;
    doctor_specialty: string | null;
    created_at: string;
  } | null;
};

export function AlertList({
  alerts,
  canTreat,
}: {
  alerts: PharmacovigilanceAlert[];
  canTreat: boolean;
}) {
  if (alerts.length === 0) {
    return (
      <p className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-600">
        {fr.app.noAlerts}
      </p>
    );
  }

  return (
    <ul className="space-y-3">
      {alerts.map((alert) => (
        <AlertCard alert={alert} canTreat={canTreat} key={alert.id} />
      ))}
    </ul>
  );
}

function AlertCard({
  alert,
  canTreat,
}: {
  alert: PharmacovigilanceAlert;
  canTreat: boolean;
}) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const segment = Array.isArray(alert.feedback?.segment)
    ? alert.feedback.segment[0]?.name
    : alert.feedback?.segment?.name;

  async function markAsTreated() {
    setSaving(true);
    setMessage("");
    try {
      const response = await fetch(`/api/alerts/${alert.id}`, { method: "PATCH" });
      if (!response.ok) {
        const result = (await response.json()) as { error?: string };
        setMessage(result.error ?? fr.errors.alert);
        return;
      }
      setMessage(fr.app.alertTreatedConfirmation);
      router.refresh();
    } catch (error) {
      console.error(`Traitement de l’alerte ${alert.id} impossible.`, error);
      setMessage(fr.errors.alert);
    } finally {
      setSaving(false);
    }
  }

  return (
    <li className="rounded-2xl border border-rose-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-rose-800">
            {fr.app.alertExcerpt}
          </p>
          <p className="mt-2 text-base font-medium text-slate-900">
            {alert.feedback?.adverse_event_excerpt ?? fr.app.unknownValue}
          </p>
        </div>
        <span className="rounded-full bg-rose-100 px-3 py-1 text-xs font-semibold text-rose-900">
          {alert.status === "open" ? fr.app.alertsOpen : fr.app.alertsTreated}
        </span>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
        <AlertDetail label={fr.app.alertProduct} value={alert.feedback?.product_label_ai} />
        <AlertDetail label={fr.app.alertSegment} value={segment} />
        <AlertDetail label={fr.app.specialtyColumn} value={alert.feedback?.doctor_specialty} />
        <AlertDetail label={fr.app.alertRegion} value={alert.feedback?.region} />
        <div>
          <dt className="text-xs text-slate-500">{fr.app.alertDate}</dt>
          <dd className="mt-1 text-slate-700">
            {new Date(alert.feedback?.created_at ?? alert.created_at).toLocaleDateString("fr-FR")}
          </dd>
        </div>
      </dl>
      {canTreat && alert.status === "open" && (
        <button
          className="mt-5 min-h-11 rounded-xl bg-teal-800 px-4 text-sm font-semibold text-white disabled:opacity-60"
          disabled={saving}
          onClick={() => void markAsTreated()}
          type="button"
        >
          {saving ? fr.app.correctionSaving : fr.app.alertTreated}
        </button>
      )}
      {message && <p aria-live="polite" className="mt-3 text-sm text-slate-600">{message}</p>}
    </li>
  );
}

function AlertDetail({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div>
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="mt-1 text-slate-700">{value ?? fr.app.unknownValue}</dd>
    </div>
  );
}
