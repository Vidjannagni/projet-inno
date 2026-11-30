import type { Metadata } from "next";
import { LoginForm } from "./login-form";
import { fr } from "@/lib/i18n";

export const metadata: Metadata = {
  title: `${fr.app.loginTitle} | ${fr.app.name}`,
};

export default function LoginPage() {
  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-10 sm:px-8">
      <div aria-hidden="true" className="pointer-events-none absolute -left-28 -top-32 h-96 w-96 rounded-full bg-teal-200/50 blur-3xl" />
      <div aria-hidden="true" className="pointer-events-none absolute -bottom-40 -right-20 h-[30rem] w-[30rem] rounded-full bg-cyan-100/70 blur-3xl" />
      <section className="relative grid w-full max-w-5xl overflow-hidden rounded-[2rem] border border-white/80 bg-white shadow-[0_32px_100px_-44px_rgba(15,118,110,0.42)] md:grid-cols-[1.05fr_0.95fr]">
        <aside className="relative hidden min-h-[38rem] overflow-hidden bg-gradient-to-br from-teal-800 via-teal-700 to-cyan-800 p-10 text-white md:flex md:flex-col md:justify-between">
          <div aria-hidden="true" className="absolute -right-28 -top-20 h-80 w-80 rounded-full border border-white/15" />
          <div aria-hidden="true" className="absolute -bottom-32 -left-16 h-80 w-80 rounded-full border-[34px] border-white/5" />
          <div className="relative flex items-center gap-3">
            <BrandMark />
            <span className="text-sm font-semibold tracking-wide">{fr.app.name}</span>
          </div>
          <div className="relative max-w-md pb-6">
            <p className="mb-4 text-xs font-bold uppercase tracking-[0.22em] text-teal-100">{fr.app.loginKicker}</p>
            <h2 className="text-4xl font-semibold leading-tight tracking-tight">{fr.app.loginStoryTitle}</h2>
            <p className="mt-5 max-w-sm text-base leading-7 text-teal-50/90">{fr.app.loginStoryBody}</p>
            <div className="mt-8 flex items-center gap-3 rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/15">
                <PulseIcon />
              </span>
              <div>
                <p className="text-sm font-semibold">{fr.app.loginFeatureTitle}</p>
                <p className="mt-0.5 text-xs text-teal-100">{fr.app.loginFeatureBody}</p>
              </div>
            </div>
          </div>
          <p className="relative text-xs text-teal-100/75">{fr.app.loginFooter}</p>
        </aside>
        <div className="flex min-h-[34rem] flex-col justify-center px-6 py-10 sm:px-12 md:px-10 lg:px-14">
          <div className="mb-9 md:hidden">
            <div className="flex items-center gap-3">
              <BrandMark dark />
              <span className="font-semibold text-slate-900">{fr.app.name}</span>
            </div>
          </div>
          <div className="mb-8">
            <p className="text-sm font-semibold text-teal-800">{fr.app.loginKicker}</p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950">
              {fr.app.loginTitle}
            </h1>
            <p className="mt-2 text-sm leading-6 text-slate-500">{fr.app.loginSubtitle}</p>
          </div>
          <LoginForm />
          <div className="mt-8 flex items-center justify-center gap-2 text-xs text-slate-400">
            <LockIcon />
            {fr.app.loginSecure}
          </div>
        </div>
      </section>
    </main>
  );
}

function BrandMark({ dark = false }: { dark?: boolean }) {
  return (
    <span className={`flex h-11 w-11 items-center justify-center rounded-2xl ${
      dark ? "bg-teal-700 text-white shadow-sm" : "bg-white/15 text-white ring-1 ring-white/20"
    }`}>
      <svg aria-hidden="true" className="h-6 w-6" fill="none" viewBox="0 0 24 24">
        <path d="M5 16.5 9.5 12l3 3 6.5-7" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" />
        <path d="M15.5 8H19v3.5" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" />
        <path d="M4 20h16" stroke="currentColor" strokeLinecap="round" strokeWidth="1.5" opacity=".65" />
      </svg>
    </span>
  );
}

function PulseIcon() {
  return (
    <svg aria-hidden="true" className="h-6 w-6" fill="none" viewBox="0 0 24 24">
      <path d="M3 12h4l2.2-6 4.1 12 2.2-6H21" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" />
    </svg>
  );
}

function LockIcon() {
  return (
    <svg aria-hidden="true" className="h-4 w-4" fill="none" viewBox="0 0 24 24">
      <rect height="10" rx="2" stroke="currentColor" strokeWidth="1.5" width="14" x="5" y="10" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}
