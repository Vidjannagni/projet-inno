"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { fr } from "@/lib/i18n";

type CountRow = { name: string; count: number };
type SentimentRow = {
  date: string;
  positif: number;
  mitigé: number;
  négatif: number;
};

export function DashboardCharts({
  categories,
  products,
  segments,
  sentiment,
}: {
  categories: CountRow[];
  products: CountRow[];
  segments: CountRow[];
  sentiment: SentimentRow[];
}) {
  return (
    <section className="mt-6 grid gap-4 lg:grid-cols-2">
      <ChartCard title={fr.app.categoriesChart}>
        {categories.some((category) => category.count > 0) ? (
          <ResponsiveContainer height="100%" width="100%">
            <BarChart data={categories} margin={{ bottom: 34, left: 0, right: 12, top: 8 }}>
              <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" vertical={false} />
              <XAxis
                angle={-20}
                dataKey="name"
                height={58}
                interval={0}
                tick={{ fill: "#64748b", fontSize: 11 }}
                textAnchor="end"
              />
              <YAxis allowDecimals={false} tick={{ fill: "#64748b", fontSize: 12 }} />
              <Tooltip />
              <Bar dataKey="count" fill="#0f766e" name={fr.app.kpiFeedbacks} radius={[5, 5, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        ) : (
          <ChartEmpty />
        )}
      </ChartCard>

      <ChartCard title={fr.app.segmentsChart}>
        {segments.some((segment) => segment.count > 0) ? (
          <ResponsiveContainer height="100%" width="100%">
            <BarChart data={segments} layout="vertical" margin={{ left: 20, right: 24 }}>
              <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" horizontal={false} />
              <XAxis allowDecimals={false} type="number" tick={{ fill: "#64748b", fontSize: 12 }} />
              <YAxis
                dataKey="name"
                type="category"
                width={160}
                tick={{ fill: "#64748b", fontSize: 11 }}
              />
              <Tooltip />
              <Bar dataKey="count" fill="#0f766e" name={fr.app.kpiFeedbacks} radius={[0, 5, 5, 0]} />
            </BarChart>
          </ResponsiveContainer>
        ) : (
          <ChartEmpty />
        )}
      </ChartCard>

      <ChartCard title={fr.app.productsChart}>
        {products.length > 0 ? (
          <ResponsiveContainer height="100%" width="100%">
            <BarChart data={products} layout="vertical" margin={{ left: 20, right: 24 }}>
              <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" horizontal={false} />
              <XAxis allowDecimals={false} type="number" tick={{ fill: "#64748b", fontSize: 12 }} />
              <YAxis
                dataKey="name"
                type="category"
                width={115}
                tick={{ fill: "#64748b", fontSize: 11 }}
              />
              <Tooltip />
              <Bar dataKey="count" fill="#0f766e" name={fr.app.kpiFeedbacks} radius={[0, 5, 5, 0]} />
            </BarChart>
          </ResponsiveContainer>
        ) : (
          <ChartEmpty />
        )}
      </ChartCard>

      <ChartCard className="lg:col-span-2" title={fr.app.sentimentChart}>
        {sentiment.length > 0 ? (
          <ResponsiveContainer height="100%" width="100%">
            <LineChart data={sentiment} margin={{ bottom: 8, left: 0, right: 16, top: 8 }}>
              <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" />
              <XAxis dataKey="date" tick={{ fill: "#64748b", fontSize: 11 }} />
              <YAxis allowDecimals={false} tick={{ fill: "#64748b", fontSize: 12 }} />
              <Tooltip />
              <Legend />
              <Line
                dataKey="positif"
                name={fr.app.sentimentPositive}
                stroke="#0f766e"
                strokeWidth={2}
                type="monotone"
              />
              <Line
                dataKey="mitigé"
                name={fr.app.sentimentMixed}
                stroke="#d97706"
                strokeWidth={2}
                type="monotone"
              />
              <Line
                dataKey="négatif"
                name={fr.app.sentimentNegative}
                stroke="#be123c"
                strokeWidth={2}
                type="monotone"
              />
            </LineChart>
          </ResponsiveContainer>
        ) : (
          <ChartEmpty />
        )}
      </ChartCard>
    </section>
  );
}

function ChartCard({
  children,
  className = "",
  title,
}: {
  children: React.ReactNode;
  className?: string;
  title: string;
}) {
  return (
    <article className={`rounded-2xl border border-slate-200 bg-white p-4 ${className}`}>
      <h2 className="mb-3 text-sm font-semibold text-slate-800">{title}</h2>
      <div className="h-64">{children}</div>
    </article>
  );
}

function ChartEmpty() {
  return (
    <div className="flex h-full items-center justify-center text-sm text-slate-500">
      {fr.app.chartNoData}
    </div>
  );
}
