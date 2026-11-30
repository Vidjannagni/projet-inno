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
  const dueCount = filtered.filter(isDue).length;

  return (
    <>
      <section className="mb-4 flex flex-wrap items-end justify-between gap-3 px-1">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900">{fr.app.doctorsListTitle}</h2>
          <p className="mt-1 text-sm text-slate-500">{fr.app.doctorsListHint}</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 shadow-sm ring-1 ring-slate-200">
            {fr.app.doctorsCount.replace("{count}", String(filtered.length))}
          </span>
          {dueCount > 0 && (
            <span className="rounded-full bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 ring-1 ring-rose-100">
              {fr.app.doctorsDueCount.replace("{count}", String(dueCount))}
            </span>
          )}
        </div>
      </section>
      <section className="mb-5 grid gap-3 rounded-2xl border border-slate-200/80 bg-white/90 p-3.5 shadow-[0_8px_24px_-20px_rgba(15,23,42,.35)] backdrop-blur sm:grid-cols-3 sm:p-4">
        <label className="relative text-sm font-medium text-slate-700 sm:col-span-3">
          <span className="sr-only">{fr.app.doctorsSearch}</span>
          <span className="pointer-events-none absolute inset-y-0 left-4 flex items-center text-slate-400">
            <SearchIcon />
          </span>
          <input
            className="min-h-12 w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2 pl-11 pr-4 text-base outline-none transition placeholder:text-slate-400 focus:border-teal-600 focus:bg-white focus:ring-4 focus:ring-teal-600/10"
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
            className="mt-1 min-h-11 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-slate-800 outline-none transition focus:border-teal-600 focus:bg-white focus:ring-4 focus:ring-teal-600/10"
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
            className="mt-1 min-h-11 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-slate-800 outline-none transition focus:border-teal-600 focus:bg-white focus:ring-4 focus:ring-teal-600/10"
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
        <p className="rounded-2xl border border-dashed border-slate-300 bg-white/80 p-8 text-center text-sm text-slate-600 shadow-sm">
          {fr.app.noDoctorsFound}
        </p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {visibleDoctors.map((doctor) => (
            <li key={doctor.id}>
              <Link
                aria-label={`${fr.app.openDoctorSpace}: ${doctor.full_name}`}
                className="group relative block overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_8px_24px_-20px_rgba(15,23,42,.4)] transition duration-200 hover:-translate-y-0.5 hover:border-teal-300 hover:shadow-[0_18px_32px_-20px_rgba(15,118,110,.4)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 sm:p-5"
                href={`/medecins/${doctor.id}`}
              >
                <div className="flex items-start gap-3">
                  <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-sm font-bold tracking-wide ${
                    doctor.priority === "A"
                      ? "bg-amber-100 text-amber-800"
                      : doctor.priority === "B"
                        ? "bg-teal-50 text-teal-800"
                        : "bg-slate-100 text-slate-600"
                  }`}>
                    {initials(doctor.full_name)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="truncate text-base font-semibold text-slate-900 group-hover:text-teal-900">{doctor.full_name}</h3>
                      <span className={`shrink-0 rounded-lg px-2 py-1 text-[11px] font-bold ${
                        doctor.priority === "A"
                          ? "bg-amber-100 text-amber-900"
                          : doctor.priority === "B"
                            ? "bg-slate-100 text-slate-700"
                            : "bg-slate-50 text-slate-500"
                      }`}>
                        {fr.app.priorityBadge.replace("{priority}", doctor.priority)}
                      </span>
                    </div>
                    <p className="mt-1 text-sm text-slate-600">
                      {doctor.specialty}{doctor.city ? ` · ${doctor.city}` : ""}
                    </p>
                  </div>
                </div>
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                  <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
                    isDue(doctor) ? "bg-rose-50 text-rose-700" : "bg-emerald-50 text-emerald-700"
                  }`}>
                    <span className={`h-1.5 w-1.5 rounded-full ${isDue(doctor) ? "bg-rose-500" : "bg-emerald-500"}`} />
                    {isDue(doctor) ? fr.app.dueBadge : fr.app.upToDateBadge}
                  </span>
                  <span className="text-xs text-slate-500">
                    {fr.app.lastVisitLabel}: <span className="font-medium text-slate-700">{relativeDate(doctor.last_feedback_at)}</span>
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
  if (!value) return fr.app.noVisitYet;
  const days = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 86_400_000));
  if (days === 0) return fr.app.today;
  if (days === 1) return fr.app.oneDayAgo;
  return fr.app.daysAgo.replace("{days}", String(days));
}

function initials(name: string) {
  const parts = name
    .replace(/^(?:Dr\.?|Docteur)\s+/iu, "")
    .trim()
    .split(/\s+/u)
    .filter(Boolean);
  return parts.slice(0, 2).map((part) => part[0]?.toLocaleUpperCase("fr") ?? "").join("");
}

function SearchIcon() {
  return (
    <svg aria-hidden="true" className="h-5 w-5" fill="none" viewBox="0 0 24 24">
      <circle cx="10.8" cy="10.8" r="6.8" stroke="currentColor" strokeWidth="1.7" />
      <path d="m16 16 4.2 4.2" stroke="currentColor" strokeLinecap="round" strokeWidth="1.7" />
    </svg>
  );
}
