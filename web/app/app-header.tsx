"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { fr } from "@/lib/i18n";
import { createClient } from "@/lib/supabase/browser";

type AppHeaderProps = {
  navigation?: { href: string; label: string }[];
};

export function AppHeader({ navigation = [] }: AppHeaderProps) {
  const router = useRouter();
  const [loggingOut, setLoggingOut] = useState(false);
  const [error, setError] = useState("");

  async function logout() {
    setLoggingOut(true);
    setError("");
    try {
      const { error: signOutError } = await createClient().auth.signOut();
      if (signOutError) throw signOutError;
      router.replace("/login");
      router.refresh();
    } catch (logoutError) {
      console.error("Déconnexion impossible.", logoutError);
      setError(fr.errors.logout);
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <header className="mb-6 rounded-2xl border border-white/80 bg-white/90 px-3 py-2.5 shadow-[0_8px_24px_-20px_rgba(15,23,42,.35)] backdrop-blur sm:px-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          aria-label={fr.app.homeLink}
          className="flex min-h-11 items-center gap-2.5 rounded-xl text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
          href="/"
        >
          <span
            aria-hidden="true"
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-teal-800 to-teal-600 text-sm font-bold text-white shadow-sm shadow-teal-900/20"
          >
            RT
          </span>
          <span className="text-sm font-bold tracking-tight sm:text-base">{fr.app.name}</span>
        </Link>

        <nav aria-label={fr.app.homeLink} className="flex flex-wrap items-center gap-2">
          <Link
            className="min-h-10 rounded-xl px-2.5 py-2 text-xs font-semibold text-slate-600 transition hover:bg-teal-50 hover:text-teal-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-700 sm:px-3 sm:text-sm"
            href="/"
          >
            {fr.app.homeLink}
          </Link>
          {navigation.map((item) => (
            <Link
              className="min-h-10 rounded-xl px-2.5 py-2 text-xs font-semibold text-slate-600 transition hover:bg-teal-50 hover:text-teal-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-700 sm:px-3 sm:text-sm"
              href={item.href}
              key={item.href}
            >
              {item.label}
            </Link>
          ))}
          <button
            className="min-h-10 rounded-xl border border-slate-200 px-2.5 py-2 text-xs font-semibold text-slate-600 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-700 disabled:cursor-wait disabled:opacity-60 sm:px-3 sm:text-sm"
            disabled={loggingOut}
            onClick={logout}
            type="button"
          >
            {loggingOut ? fr.app.loggingOut : fr.app.logout}
          </button>
        </nav>
      </div>
      {error && (
        <p aria-live="polite" className="mt-2 text-right text-sm text-rose-700">
          {error}
        </p>
      )}
    </header>
  );
}
