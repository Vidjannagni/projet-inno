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
    <header className="mb-7 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm sm:px-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          aria-label={fr.app.homeLink}
          className="flex min-h-11 items-center gap-3 rounded-xl text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
          href="/"
        >
          <span
            aria-hidden="true"
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-800 text-sm font-bold text-white"
          >
            RT
          </span>
          <span className="font-semibold">{fr.app.name}</span>
        </Link>

        <nav aria-label={fr.app.homeLink} className="flex flex-wrap items-center gap-2">
          <Link
            className="min-h-10 rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-700"
            href="/"
          >
            {fr.app.homeLink}
          </Link>
          {navigation.map((item) => (
            <Link
              className="min-h-10 rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-700"
              href={item.href}
              key={item.href}
            >
              {item.label}
            </Link>
          ))}
          <button
            className="min-h-10 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 transition hover:border-rose-300 hover:bg-rose-50 hover:text-rose-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-700 disabled:cursor-wait disabled:opacity-60"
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
