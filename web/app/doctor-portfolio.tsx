"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { fr } from "@/lib/i18n";

export type PortfolioDoctor = {
  id: string;
  full_name: string;
  specialty: string;
  city: string | null;
  priority: "A" | "B" | "C";
  visit_frequency_days: number | null;
  last_feedback_at: string | null;
};

export function DoctorPortfolio({ doctors }: { doctors: PortfolioDoctor[] }) {
  const [search, setSearch] = useState("");
  const [specialty, setSpecialty] = useState("");
  const [priority, setPriority] = useState("");
  const [page, setPage] = useState(0);
  const specialties = useMemo(
    () => [...new Set(doctors.map((doctor) => doctor.specialty))].sort((a, b) => a.localeCompare(b, "fr")),
    [doctors],
  );
  const filtered = useMemo(() => {
    const query = search.trim().toLocaleLowerCase("fr");
    return doctors
      .filter((doctor) => {
        const searchable = `${doctor.full_name} ${doctor.specialty} ${doctor.city ?? ""}`.toLocaleLowerCase("fr");
        return (
          (!query || searchable.includes(query)) &&
          (!specialty || doctor.specialty === specialty) &&
          (!priority || doctor.priority === priority)
        );
      })
      .sort((left, right) => {
        const dueDifference = Number(isDue(right)) - Number(isDue(left));
        if (dueDifference) return dueDifference;
        const priorityDifference = left.priority.localeCompare(right.priority);
        if (priorityDifference) return priorityDifference;
        return left.full_name.localeCompare(right.full_name, "fr");
      });
  }, [doctors, priority, search, specialty]);
  const pageSize = 50;
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const visibleDoctors = filtered.slice(page * pageSize, (page + 1) * pageSize);

  return (
    <>
      <section className="mb-5 grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-3">
        <label className="text-sm font-medium text-slate-700 sm:col-span-3">
          <span className="sr-only">{fr.app.doctorsSearch}</span>
          <input
            className="min-h-12 w-full rounded-xl border border-slate-300 px-4 text-base outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-700/20"
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(0);
            }}
            placeholder={fr.app.doctorsSearch}
            type="search"
            value={search}
          />
        </label>
        <label className="text-sm font-medium text-slate-700">
          {fr.app.specialtyColumn}
          <select
            className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3"
            onChange={(event) => {
              setSpecialty(event.target.value);
              setPage(0);
            }}
            value={specialty}
          >
            <option value="">{fr.app.specialtyAll}</option>
            {specialties.map((value) => <option key={value} value={value}>{value}</option>)}
          </select>
        </label>
        <label className="text-sm font-medium text-slate-700">
          {fr.app.doctorPriority}
          <select
            className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3"
            onChange={(event) => {
              setPriority(event.target.value);
              setPage(0);
            }}
            value={priority}
          >
            <option value="">{fr.app.priorityAll}</option>
            <option value="A">{fr.app.priorityA}</option>
            <option value="B">{fr.app.priorityB}</option>
            <option value="C">{fr.app.priorityC}</option>
          </select>
        </label>
      </section>
      {filtered.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-600">
          {fr.app.noDoctorsFound}
        </p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {visibleDoctors.map((doctor) => (
            <li key={doctor.id}>
              <Link
                className="block rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-teal-300 hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
                href={`/medecins/${doctor.id}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="truncate text-base font-semibold text-slate-900">{doctor.full_name}</h2>
                    <p className="mt-1 text-sm text-slate-600">
                      {doctor.specialty}{doctor.city ? ` · ${doctor.city}` : ""}
                    </p>
                  </div>
                  <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${
                    doctor.priority === "A"
                      ? "bg-rose-100 text-rose-800"
                      : doctor.priority === "B"
                        ? "bg-amber-100 text-amber-800"
                        : "bg-slate-100 text-slate-700"
                  }`}>
                    {fr.app.priorityBadge.replace("{priority}", doctor.priority)}
                  </span>
                </div>
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className={isDue(doctor) ? "font-semibold text-rose-700" : "text-slate-500"}>
                    {isDue(doctor) ? fr.app.dueVisit : fr.app.visitUpToDate}
                  </span>
                  <span className="text-slate-500">
                    {fr.app.lastFeedback}: {relativeDate(doctor.last_feedback_at)}
                  </span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {filtered.length > pageSize && (
        <nav aria-label={fr.app.historyTitle} className="mt-5 flex items-center justify-between gap-3">
          <button
            className="min-h-11 rounded-xl border border-slate-300 px-4 text-sm font-semibold text-slate-700 disabled:opacity-40"
            disabled={page === 0}
            onClick={() => setPage((current) => Math.max(0, current - 1))}
            type="button"
          >
            {fr.app.previousPage}
          </button>
          <span className="text-sm text-slate-600">
            {fr.app.historyPage.replace("{page}", String(page + 1)).replace("{total}", String(pageCount))}
          </span>
          <button
            className="min-h-11 rounded-xl border border-slate-300 px-4 text-sm font-semibold text-slate-700 disabled:opacity-40"
            disabled={page + 1 >= pageCount}
            onClick={() => setPage((current) => Math.min(pageCount - 1, current + 1))}
            type="button"
          >
            {fr.app.nextPage}
          </button>
        </nav>
      )}
    </>
  );
}

function isDue(doctor: PortfolioDoctor) {
  if (!doctor.visit_frequency_days) return false;
  if (!doctor.last_feedback_at) return true;
  const elapsedDays = (Date.now() - new Date(doctor.last_feedback_at).getTime()) / 86_400_000;
  return elapsedDays >= doctor.visit_frequency_days;
}

function relativeDate(value: string | null) {
  if (!value) return fr.app.noDoctorFeedbackYet;
  const days = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 86_400_000));
  if (days === 0) return fr.app.today;
  if (days === 1) return fr.app.oneDayAgo;
  return fr.app.daysAgo.replace("{days}", String(days));
}
