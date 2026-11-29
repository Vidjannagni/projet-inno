"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { fr } from "@/lib/i18n";

const items = [
  { href: "/", label: fr.app.doctorsTitle },
  { href: "/retour-rapide", label: fr.app.quickFeedback, prominent: true },
  { href: "/historique", label: fr.app.historyTitle },
  { href: "/profil", label: fr.app.profileTitle },
];

export function MsrBottomNav() {
  const pathname = usePathname();
  return (
    <nav
      aria-label={fr.app.doctorsTitle}
      className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-8px_24px_rgba(15,23,42,0.06)] backdrop-blur"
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
                className={`flex min-h-12 items-center justify-center rounded-xl px-1 text-center text-xs font-semibold transition sm:text-sm ${
                  item.prominent
                    ? "bg-teal-800 text-white hover:bg-teal-900"
                    : active
                      ? "bg-teal-50 text-teal-900"
                      : "text-slate-600 hover:bg-slate-100"
                }`}
                href={item.href}
              >
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
