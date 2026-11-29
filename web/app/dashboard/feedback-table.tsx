"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { fr } from "@/lib/i18n";
import type {
  DashboardCategory,
  DashboardProduct,
  FeedbackRow,
} from "@/lib/dashboard";

type CorrectionValues = {
  productId: string;
  doctorSpecialty: string;
  objectionOrNeed: string;
  competitorMentioned: string;
  sentiment: string;
  categories: string[];
  adverseEventExcerpt: string;
};

const sentimentOptions = [
  ["positif", fr.app.sentimentPositive],
  ["mitigé", fr.app.sentimentMixed],
  ["négatif", fr.app.sentimentNegative],
] as const;

export function FeedbackTable({
  canCorrect,
  categories,
  feedbacks,
  products,
}: {
  canCorrect: boolean;
  categories: DashboardCategory[];
  feedbacks: FeedbackRow[];
  products: DashboardProduct[];
}) {
  return (
    <section className="mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-white">
      <div className="border-b border-slate-200 px-4 py-4">
        <h2 className="text-base font-semibold text-slate-900">
          {fr.app.feedbackTable}
        </h2>
      </div>
      {feedbacks.length === 0 ? (
        <p className="p-5 text-sm text-slate-500">{fr.app.noFeedback}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1080px] border-collapse text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">{fr.app.dateColumn}</th>
                <th className="px-4 py-3">{fr.app.productColumn}</th>
                <th className="px-4 py-3">{fr.app.segmentColumn}</th>
                <th className="px-4 py-3">{fr.app.needColumn}</th>
                <th className="px-4 py-3">{fr.app.specialtyColumn}</th>
                <th className="px-4 py-3">{fr.app.competitorColumn}</th>
                <th className="px-4 py-3">{fr.app.categoryColumn}</th>
                <th className="px-4 py-3">{fr.app.sentimentColumn}</th>
                <th className="px-4 py-3">{fr.app.reviewColumn}</th>
                <th className="px-4 py-3">{fr.app.actionsColumn}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {feedbacks.map((feedback) => (
                <FeedbackTableRow
                  canCorrect={canCorrect}
                  categories={categories}
                  feedback={feedback}
                  key={feedback.id}
                  products={products}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function FeedbackTableRow({
  canCorrect,
  categories,
  feedback,
  products,
}: {
  canCorrect: boolean;
  categories: DashboardCategory[];
  feedback: FeedbackRow;
  products: DashboardProduct[];
}) {
  const router = useRouter();
  const [values, setValues] = useState<CorrectionValues>(() => ({
    productId: feedback.product_id ?? "",
    doctorSpecialty: feedback.doctor_specialty ?? "",
    objectionOrNeed: feedback.objection_or_need ?? "",
    competitorMentioned: feedback.competitor_mentioned ?? "",
    sentiment: feedback.sentiment ?? "",
    categories: feedback.categories.map((category) => category.slug),
    adverseEventExcerpt: feedback.adverse_event_excerpt ?? "",
  }));
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  async function saveCorrections(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const corrections: Record<string, unknown> = {
      doctor_specialty: values.doctorSpecialty || null,
      objection_or_need: values.objectionOrNeed || null,
      competitor_mentioned: values.competitorMentioned || null,
      sentiment: values.sentiment || null,
      categories: values.categories,
      adverse_event_excerpt: values.adverseEventExcerpt || null,
      ...(feedback.needs_review ? { needs_review: false } : {}),
    };
    if (values.productId !== (feedback.product_id ?? "")) {
      corrections.product_id = values.productId || null;
    }
    await save(corrections);
  }

  async function clearReviewFlag() {
    await save({ needs_review: false });
  }

  async function save(corrections: Record<string, unknown>) {
    setSaving(true);
    setMessage("");
    try {
      const response = await fetch(`/api/feedback/${feedback.id}/corrections`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ corrections }),
      });
      if (!response.ok) {
        const result = (await response.json()) as { error?: string };
        setMessage(result.error ?? fr.errors.corrections);
        return;
      }
      setMessage(fr.app.correctionDone);
      router.refresh();
    } catch (error) {
      console.error("Enregistrement de la correction impossible.", error);
      setMessage(fr.errors.corrections);
    } finally {
      setSaving(false);
    }
  }

  return (
    <tr>
      <td className="whitespace-nowrap px-4 py-3 text-slate-600">
        {new Date(feedback.created_at).toLocaleDateString("fr-FR", {
          day: "numeric",
          month: "short",
          year: "numeric",
        })}
      </td>
      <td className="px-4 py-3 font-medium text-slate-800">
        {feedback.product_label_ai ?? fr.app.notMatched}
      </td>
      <td className="px-4 py-3 text-slate-600">
        {feedback.segment_name ?? fr.app.unknownValue}
      </td>
      <td className="max-w-64 px-4 py-3 text-slate-700">
        {feedback.objection_or_need ?? fr.app.unknownValue}
      </td>
      <td className="px-4 py-3 text-slate-600">
        {feedback.doctor_specialty ?? fr.app.unknownValue}
      </td>
      <td className="px-4 py-3 text-slate-600">
        {feedback.competitor_mentioned ?? fr.app.unknownValue}
      </td>
      <td className="px-4 py-3 text-slate-600">
        <div className="flex flex-wrap gap-1">
          {feedback.categories.map((category) => (
            <span className="rounded-full bg-teal-50 px-2 py-0.5 text-xs text-teal-800" key={category.slug}>
              {category.label_fr}
            </span>
          ))}
        </div>
      </td>
      <td className="px-4 py-3 text-slate-700">
        {feedback.sentiment ?? fr.app.unknownValue}
      </td>
      <td className="px-4 py-3">
        {feedback.needs_review ? (
          <div className="space-y-1">
            <span className="inline-block rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-900">
              {fr.app.reviewBadge}
            </span>
            {feedback.review_reasons.length > 0 && (
              <ul className="list-inside list-disc text-xs text-amber-900">
                {feedback.review_reasons.map((reason) => (
                  <li key={reason}>{reviewReasonLabel(reason)}</li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <span className="text-xs text-slate-500">{fr.app.reviewCleared}</span>
        )}
      </td>
      <td className="min-w-40 px-4 py-3">
        {canCorrect && <details className="text-sm">
          <summary className="cursor-pointer font-semibold text-teal-800">
            {fr.app.correctAction}
          </summary>
          <form className="mt-3 grid min-w-72 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3" onSubmit={saveCorrections}>
            <label className="text-xs font-medium text-slate-700">
              {fr.app.correctedProduct}
              <select
                className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm"
                onChange={(event) => setValues({ ...values, productId: event.target.value })}
                value={values.productId}
              >
                <option value="">{fr.app.notMatched}</option>
                {values.productId && !products.some((product) => product.id === values.productId) && (
                  <option value={values.productId} disabled>
                    {feedback.product_label_ai ?? fr.app.notMatched}
                    {feedback.segment_name ? ` — ${feedback.segment_name}` : ""}
                    {` (${fr.app.productArchived})`}
                  </option>
                )}
                {products.map((product) => (
                  <option key={product.id} value={product.id}>
                    {product.brand}{product.segment_name ? ` — ${product.segment_name}` : ""}
                  </option>
                ))}
              </select>
            </label>
            <TextCorrection
              label={fr.app.specialtyColumn}
              onChange={(doctorSpecialty) => setValues({ ...values, doctorSpecialty })}
              value={values.doctorSpecialty}
            />
            <label className="text-xs font-medium text-slate-700">
              {fr.app.needColumn}
              <textarea
                className="mt-1 min-h-16 w-full rounded-lg border border-slate-300 bg-white p-2 text-sm"
                onChange={(event) => setValues({ ...values, objectionOrNeed: event.target.value })}
                value={values.objectionOrNeed}
              />
            </label>
            <TextCorrection
              label={fr.app.competitorColumn}
              onChange={(competitorMentioned) => setValues({ ...values, competitorMentioned })}
              value={values.competitorMentioned}
            />
            <label className="text-xs font-medium text-slate-700">
              {fr.app.sentimentColumn}
              <select
                className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm"
                onChange={(event) => setValues({ ...values, sentiment: event.target.value })}
                value={values.sentiment}
              >
                <option value="">{fr.app.sentimentNone}</option>
                {sentimentOptions.map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </label>
            <label className="text-xs font-medium text-slate-700">
              {fr.app.categoryOptions}
              <select
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 text-sm"
                multiple
                onChange={(event) =>
                  setValues({
                    ...values,
                    categories: Array.from(
                      event.currentTarget.selectedOptions,
                      (option) => option.value,
                    ),
                  })
                }
                size={Math.min(categories.length, 5)}
                value={values.categories}
              >
                {categories.map((category) => (
                  <option key={category.slug} value={category.slug}>
                    {category.label_fr}
                  </option>
                ))}
              </select>
              <span className="mt-1 block font-normal">{fr.app.correctionCategoriesHint}</span>
            </label>
            {feedback.adverse_event && (
              <label className="text-xs font-medium text-slate-700">
                {fr.app.adverseExcerpt}
                <textarea
                  className="mt-1 min-h-16 w-full rounded-lg border border-slate-300 bg-white p-2 text-sm"
                  onChange={(event) => setValues({ ...values, adverseEventExcerpt: event.target.value })}
                  value={values.adverseEventExcerpt}
                />
              </label>
            )}
            <button
              className="min-h-10 rounded-lg bg-teal-800 px-3 text-xs font-semibold text-white disabled:opacity-60"
              disabled={saving}
              type="submit"
            >
              {saving ? fr.app.correctionSaving : fr.app.correctionSubmit}
            </button>
            {feedback.needs_review && (
              <button
                className="min-h-10 rounded-lg border border-amber-500 px-3 text-xs font-semibold text-amber-900 disabled:opacity-60"
                disabled={saving}
                onClick={clearReviewFlag}
                type="button"
              >
                {fr.app.reviewClear}
              </button>
            )}
            {message && <p aria-live="polite" className="text-xs text-slate-600">{message}</p>}
          </form>
        </details>}
      </td>
    </tr>
  );
}

function reviewReasonLabel(reason: string) {
  const labels: Record<string, string> = {
    low_confidence: fr.app.reviewReasonLowConfidence,
    product_unmatched: fr.app.reviewReasonProductUnmatched,
    product_ambiguous: fr.app.reviewReasonProductAmbiguous,
    no_category: fr.app.reviewReasonNoCategory,
    document_unreadable: fr.app.documentUnreadable,
  };
  return labels[reason] ?? fr.app.reviewBadge;
}

function TextCorrection({
  label,
  onChange,
  value,
}: {
  label: string;
  onChange: (value: string) => void;
  value: string;
}) {
  return (
    <label className="text-xs font-medium text-slate-700">
      {label}
      <input
        className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm"
        onChange={(event) => onChange(event.target.value)}
        value={value}
      />
    </label>
  );
}
