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

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="fr">
      <body>{children}</body>
      <PwaRegistration />
    </html>
  );
}
