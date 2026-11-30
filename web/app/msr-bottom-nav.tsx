"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { fr } from "@/lib/i18n";

const items = [
  { href: "/", label: fr.app.doctorsTitle, icon: "doctors" },
  { href: "/retour-rapide", label: fr.app.quickFeedback, icon: "quick", prominent: true },
  { href: "/historique", label: fr.app.historyTitle, icon: "history" },
  { href: "/profil", label: fr.app.profileTitle, icon: "profile" },
];

export function MsrBottomNav() {
  const pathname = usePathname();
  return (
    <nav
      aria-label={fr.app.doctorsTitle}
      className="fixed inset-x-0 bottom-0 z-30 border-t border-white/70 bg-white/90 pb-[env(safe-area-inset-bottom)] shadow-[0_-12px_36px_rgba(15,23,42,0.09)] backdrop-blur-xl"
    >
      <ul className="mx-auto grid min-h-16 max-w-xl grid-cols-4 items-center gap-1 px-2">
        {items.map((item) => {
          const active =
            item.href === "/"
              ? pathname === "/" || pathname.startsWith("/medecins/")
              : pathname === item.href;
          return (
            <li className="min-w-0" key={item.href}>
              <Link
                aria-current={active ? "page" : undefined}
                className={`flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl px-1 text-center text-[10px] font-semibold transition sm:text-xs ${
                  item.prominent
                    ? active
                      ? "bg-teal-800 text-white shadow-md shadow-teal-900/20"
                      : "text-teal-800 hover:bg-teal-50"
                    : active
                      ? "bg-teal-50 text-teal-900"
                      : "text-slate-600 hover:bg-slate-100"
                }`}
                href={item.href}
              >
                <NavIcon name={item.icon} />
                <span className="truncate">{item.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function NavIcon({ name }: { name: string }) {
  const paths: Record<string, React.ReactNode> = {
    doctors: <><circle cx="9" cy="8" r="3" /><path d="M3.5 19a5.5 5.5 0 0 1 11 0M16 8h5m-2.5-2.5v5" /></>,
    quick: <><path d="M12 3v18M3 12h18" /></>,
    history: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
    profile: <><circle cx="12" cy="8" r="3.5" /><path d="M4.5 20a7.5 7.5 0 0 1 15 0" /></>,
  };
  return (
    <svg aria-hidden="true" className="h-5 w-5" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7" viewBox="0 0 24 24">
      {paths[name]}
    </svg>
  );
}
