import type { Metadata } from "next";
import { LoginForm } from "./login-form";
import { fr } from "@/lib/i18n";

export const metadata: Metadata = {
  title: `${fr.app.loginTitle} | ${fr.app.name}`,
};

export default function LoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center px-5 py-12">
      <section className="w-full max-w-sm rounded-3xl bg-white p-7 shadow-sm">
        <p className="text-sm font-semibold text-teal-800">{fr.app.name}</p>
        <h1 className="mt-2 text-2xl font-bold text-slate-900">
          {fr.app.loginTitle}
        </h1>
        <LoginForm />
      </section>
    </main>
  );
}
