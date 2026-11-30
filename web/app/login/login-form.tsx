"use client";

import { useState, type FormEvent } from "react";
import { fr } from "@/lib/i18n";
import { createClient } from "@/lib/supabase/browser";

export function LoginForm() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError("");

    try {
      const supabase = createClient();
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email,
        password,
      });
      if (signInError) {
        setError(fr.errors.login);
        return;
      }
      window.location.replace("/");
    } catch (loginError) {
      console.error("Échec de connexion.", loginError);
      setError(fr.errors.login);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form className="space-y-5" onSubmit={submit}>
      <label className="block text-sm font-semibold text-slate-700">
        {fr.app.loginEmail}
        <input
          autoComplete="email"
          className="mt-2 min-h-[3.25rem] w-full rounded-xl border border-slate-200 bg-slate-50/70 px-4 text-base outline-none transition focus:border-teal-600 focus:bg-white focus:ring-4 focus:ring-teal-600/10"
          onChange={(event) => setEmail(event.target.value)}
          required
          type="email"
          value={email}
        />
      </label>
      <label className="block text-sm font-semibold text-slate-700">
        {fr.app.loginPassword}
        <input
          autoComplete="current-password"
          className="mt-2 min-h-[3.25rem] w-full rounded-xl border border-slate-200 bg-slate-50/70 px-4 text-base outline-none transition focus:border-teal-600 focus:bg-white focus:ring-4 focus:ring-teal-600/10"
          onChange={(event) => setPassword(event.target.value)}
          required
          type="password"
          value={password}
        />
      </label>
      {error && (
        <p aria-live="polite" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </p>
      )}
      <button
        className="group flex min-h-[3.25rem] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-teal-800 to-teal-700 px-5 font-semibold text-white shadow-lg shadow-teal-900/15 transition hover:-translate-y-0.5 hover:from-teal-900 hover:to-teal-800 hover:shadow-xl disabled:translate-y-0 disabled:opacity-60"
        disabled={submitting}
        type="submit"
      >
        {submitting ? fr.app.loginSubmitting : fr.app.loginSubmit}
      </button>
    </form>
  );
}
