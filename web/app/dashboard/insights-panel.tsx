"use client";

import { useState } from "react";
import { fr } from "@/lib/i18n";

export type InsightsSummary = {
  summary: string;
  top_objections: string[];
  needs: string[];
  competitors_cited: string[];
  sentiment_trend: string;
};

export function InsightsPanel({
  category,
  territory,
  manager,
  msr,
  specialty,
  doctor,
  from,
  initialCreatedAt,
  initialSummary,
  product,
  region,
  segment,
  to,
}: {
  category: string;
  territory: string;
  manager: string;
  msr: string;
  specialty: string;
  doctor: string;
  from: string;
  initialCreatedAt: string | null;
  initialSummary: InsightsSummary | null;
  product: string;
  region: string;
  segment: string;
  to: string;
}) {
  const [summary, setSummary] = useState(initialSummary);
  const [createdAt, setCreatedAt] = useState(initialCreatedAt);
  const [includedCount, setIncludedCount] = useState<number | null>(null);
  const [truncated, setTruncated] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [message, setMessage] = useState("");

  async function generate() {
    setGenerating(true);
    setMessage("");
    try {
      const response = await fetch("/api/insights", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          from,
          to,
          product,
          region,
          category,
          segment,
          territory,
          manager,
          msr,
          specialty,
          doctor,
        }),
      });
      const result = (await response.json()) as {
        error?: string;
        summary?: InsightsSummary;
        createdAt?: string;
        includedCount?: number;
        truncated?: boolean;
      };
      if (!response.ok || !result.summary || !result.createdAt) {
        setMessage(result.error ?? fr.errors.insights);
        return;
      }
      setSummary(result.summary);
      setCreatedAt(result.createdAt);
      setIncludedCount(result.includedCount ?? null);
      setTruncated(result.truncated ?? false);
      setMessage(fr.app.insightsGenerated);
    } catch (error) {
      console.error("Génération de la synthèse impossible.", error);
      setMessage(fr.errors.insights);
    } finally {
      setGenerating(false);
    }
  }

  return (
    <section className="mt-6 rounded-2xl border border-teal-200 bg-teal-50/60 p-4 sm:p-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">{fr.app.insightsTitle}</h2>
          <p className="mt-1 text-sm text-slate-600">{fr.app.insightsScope}</p>
        </div>
        <button
          className="min-h-11 rounded-xl bg-teal-800 px-4 font-semibold text-white disabled:opacity-60"
          disabled={generating}
          onClick={() => void generate()}
          type="button"
        >
          {generating ? fr.app.insightsGenerating : fr.app.generateInsights}
        </button>
      </div>

      {summary ? (
        <div className="mt-5 space-y-4 text-sm text-slate-700">
          <InsightList title={fr.app.insightsSummary} values={[summary.summary]} />
          <div className="grid gap-4 sm:grid-cols-2">
            <InsightList title={fr.app.insightsObjections} values={summary.top_objections} />
            <InsightList title={fr.app.insightsNeeds} values={summary.needs} />
            <InsightList title={fr.app.insightsCompetitors} values={summary.competitors_cited} />
            <InsightList title={fr.app.insightsSentiment} values={[summary.sentiment_trend]} />
          </div>
          {includedCount !== null && (
            <p className="text-xs text-slate-500">
              {includedCount} {fr.app.insightsCount}
              {truncated ? ` — ${fr.app.insightsLimited}` : ""}
            </p>
          )}
          {createdAt && (
            <p className="text-xs text-slate-500">
              {new Date(createdAt).toLocaleString("fr-FR")}
            </p>
          )}
        </div>
      ) : (
        <p className="mt-5 text-sm text-slate-600">{fr.app.noInsights}</p>
      )}
      {message && (
        <p aria-live="polite" className="mt-4 text-sm text-slate-700">{message}</p>
      )}
    </section>
  );
}

function InsightList({ title, values }: { title: string; values: string[] }) {
  return (
    <div>
      <h3 className="font-semibold text-slate-800">{title}</h3>
      {values.length > 0 ? (
        <ul className="mt-1 list-inside list-disc space-y-1">
          {values.map((value, index) => <li key={`${index}-${value}`}>{value}</li>)}
        </ul>
      ) : (
        <p className="mt-1 text-slate-500">{fr.app.unknownValue}</p>
      )}
    </div>
  );
}
