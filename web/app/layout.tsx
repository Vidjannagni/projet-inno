import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Retours terrain",
  description: "Partagez simplement les retours du terrain.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="fr">
      <body>{children}</body>
    </html>
  );
}
