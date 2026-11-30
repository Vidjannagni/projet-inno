"use client";

import { useMemo, useState } from "react";
import { fr } from "@/lib/i18n";

export type FeedbackHistoryItem = {
  id: string;
  created_at: string;
  processing_status: string;
  product_label_ai: string | null;
  objection_or_need: string | null;
  sentiment: string | null;
  doctor: { id: string; full_name: string } | null;
  feedback_categories: {
    categories: { label_fr: string } | null;
  }[];
};

export function FeedbackHistory({
  feedbacks,
  showDoctor = false,
  emptyMessage = fr.app.noHistory,
}: {
  feedbacks: FeedbackHistoryItem[];
  showDoctor?: boolean;
  emptyMessage?: string;
}) {
  const [doctorFilter, setDoctorFilter] = useState("");
  const doctors = useMemo(() => {
    const uniqueDoctors = new Map<string, string>();
    for (const feedback of feedbacks) {
      if (feedback.doctor) uniqueDoctors.set(feedback.doctor.id, feedback.doctor.full_name);
    }
    return [...uniqueDoctors].sort((left, right) => left[1].localeCompare(right[1], "fr"));
  }, [feedbacks]);
  const filtered = doctorFilter
    ? feedbacks.filter((feedback) => feedback.doctor?.id === doctorFilter)
    : feedbacks;

  return (
    <section>
      {showDoctor && (
        <label className="mb-4 block text-sm font-medium text-slate-700">
          {fr.app.historyFilterDoctor}
          <select
            className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3 sm:max-w-sm"
            onChange={(event) => setDoctorFilter(event.target.value)}
            value={doctorFilter}
          >
            <option value="">{fr.app.historyAllDoctors}</option>
            {doctors.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
      )}
      {filtered.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-600">
          {emptyMessage}
        </p>
      ) : (
        <ol className="relative space-y-3 before:absolute before:bottom-5 before:left-[1.4rem] before:top-5 before:w-px before:bg-slate-200">
          {filtered.map((feedback) => (
            <li className="relative ml-5 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_8px_24px_-20px_rgba(15,23,42,.35)] transition hover:border-teal-200 sm:p-5" key={feedback.id}>
              <span aria-hidden="true" className={`absolute -left-[1.7rem] top-5 h-3 w-3 rounded-full border-2 border-white ring-1 ${
                feedback.processing_status === "completed" ? "bg-emerald-500 ring-emerald-200" : "bg-amber-400 ring-amber-200"
              }`} />
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  {showDoctor && feedback.doctor && (
                    <p className="mb-1 text-sm font-semibold text-teal-900">{feedback.doctor.full_name}</p>
                  )}
                  <time className="text-xs text-slate-500" dateTime={feedback.created_at}>
                    {new Date(feedback.created_at).toLocaleString("fr-FR", {
                      dateStyle: "medium",
                      timeStyle: "short",
                    })}
                  </time>
                </div>
                <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                  feedback.processing_status === "completed"
                    ? "bg-emerald-50 text-emerald-800"
                    : feedback.processing_status === "error" || feedback.processing_status === "failed"
                      ? "bg-rose-50 text-rose-800"
                      : "bg-amber-50 text-amber-800"
                }`}>
                  {statusLabel(feedback.processing_status)}
                </span>
              </div>
              <p className="mt-3 text-sm font-semibold text-slate-900">
                {feedback.product_label_ai ?? fr.app.productNotSpecified}
              </p>
              <p className="mt-1 text-sm text-slate-700">
                {feedback.objection_or_need ?? fr.app.noSummary}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {feedback.sentiment && (
                  <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-700">
                    {sentimentLabel(feedback.sentiment)}
                  </span>
                )}
                {feedback.feedback_categories
                  .map((edge) => edge.categories?.label_fr)
                  .filter((label): label is string => Boolean(label))
                  .map((label) => (
                    <span className="rounded-full bg-teal-50 px-2.5 py-1 text-xs text-teal-900" key={label}>
                      {label}
                    </span>
                  ))}
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function statusLabel(status: string) {
  if (status === "completed") return fr.app.feedbackDone;
  if (status === "error" || status === "failed") return fr.app.feedbackFailed;
  return fr.app.feedbackInProgress;
}

function sentimentLabel(sentiment: string) {
  if (sentiment === "positif") return fr.app.sentimentPositive;
  if (sentiment === "mitigé") return fr.app.sentimentMixed;
  if (sentiment === "négatif") return fr.app.sentimentNegative;
  return sentiment;
}
