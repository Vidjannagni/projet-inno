import type { Metadata } from "next";
import { fr } from "@/lib/i18n";
import { PwaRegistration } from "./pwa-registration";
import "./globals.css";

export const metadata: Metadata = {
  title: fr.app.name,
  description: fr.app.description,
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: fr.app.name,
    statusBarStyle: "default",
  },
};

function environmentLabel() {
  const environment = process.env.VERCEL_ENV;
  if (environment === "production") return fr.app.environmentProduction;
  if (environment === "preview") return fr.app.environmentPreview;
  if (environment === "development") return fr.app.environmentDevelopment;
  return fr.app.environmentLocal;
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="fr">
      <body>
        {children}
        <footer className="border-t border-slate-200 px-4 py-3 text-center text-xs text-slate-500">
          {fr.app.versionLabel} {process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? "local"}
          {" · "}
          {environmentLabel()}
        </footer>
        <PwaRegistration />
      </body>
    </html>
  );
}
