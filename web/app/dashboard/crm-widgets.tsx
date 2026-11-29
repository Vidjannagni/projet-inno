import { fr } from "@/lib/i18n";

type BarItem = { name: string; count: number };
type CoverageItem = {
  name: string;
  covered: number;
  total: number;
  percentage: number;
};
type ObjectionItem = {
  specialty: string;
  objection: string;
  count: number;
};
type NotVisitedItem = {
  name: string;
  specialty: string;
  city: string | null;
};

export function CrmWidgets({
  territories,
  coverage,
  objections,
  notVisited,
}: {
  territories: BarItem[];
  coverage: CoverageItem[];
  objections: ObjectionItem[];
  notVisited: NotVisitedItem[];
}) {
  return (
    <section className="mt-6 grid gap-4 lg:grid-cols-2">
      <article className="rounded-2xl border border-slate-200 bg-white p-4">
        <h2 className="mb-4 text-sm font-semibold text-slate-800">{fr.app.feedbackByTerritory}</h2>
        {territories.length ? (
          <ul className="space-y-3">
            {territories.map((item) => {
              const max = Math.max(...territories.map(({ count }) => count), 1);
              const width = Math.max(2, Math.round((item.count / max) * 100));
              return (
                <li key={item.name}>
                  <div className="mb-1 flex justify-between gap-3 text-xs">
                    <span className="truncate text-slate-700">{item.name}</span>
                    <span className="font-semibold text-slate-900">{item.count}</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full rounded-full bg-teal-700" style={{ width: `${width}%` }} />
                  </div>
                </li>
              );
            })}
          </ul>
        ) : <WidgetEmpty />}
      </article>

      <article className="rounded-2xl border border-slate-200 bg-white p-4">
        <h2 className="mb-4 text-sm font-semibold text-slate-800">{fr.app.msrDoctorCoverage}</h2>
        {coverage.length ? (
          <ul className="space-y-3">
            {coverage.map((item) => (
              <li key={item.name}>
                <div className="mb-1 flex justify-between gap-3 text-xs">
                  <span className="truncate text-slate-700">{item.name}</span>
                  <span className="font-semibold text-slate-900">
                    {item.percentage} % · {item.covered}/{item.total}
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                  <div className="h-full rounded-full bg-indigo-600" style={{ width: `${item.percentage}%` }} />
                </div>
              </li>
            ))}
          </ul>
        ) : <WidgetEmpty />}
      </article>

      <article className="rounded-2xl border border-slate-200 bg-white p-4">
        <h2 className="mb-4 text-sm font-semibold text-slate-800">{fr.app.topObjectionsBySpecialty}</h2>
        {objections.length ? (
          <ul className="divide-y divide-slate-100">
            {objections.map((item) => (
              <li className="flex items-start justify-between gap-3 py-2 text-sm" key={`${item.specialty}:${item.objection}`}>
                <span>
                  <span className="block text-xs font-medium text-teal-800">{item.specialty}</span>
                  <span className="text-slate-700">{item.objection}</span>
                </span>
                <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
                  {item.count}
                </span>
              </li>
            ))}
          </ul>
        ) : <WidgetEmpty />}
      </article>

      <article className="rounded-2xl border border-slate-200 bg-white p-4">
        <h2 className="mb-4 text-sm font-semibold text-slate-800">{fr.app.doctorsNotVisited}</h2>
        {notVisited.length ? (
          <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto">
            {notVisited.map((doctor) => (
              <li className="py-2" key={doctor.name}>
                <p className="text-sm font-semibold text-slate-800">{doctor.name}</p>
                <p className="mt-0.5 text-xs text-slate-500">
                  {doctor.specialty}{doctor.city ? ` · ${doctor.city}` : ""}
                </p>
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-slate-600">{fr.app.noDoctorsNotVisited}</p>}
      </article>
    </section>
  );
}

function WidgetEmpty() {
  return <p className="text-sm text-slate-500">{fr.app.noCrmData}</p>;
}
