import type { Metadata } from "next";
import type { CSSProperties, ReactNode } from "react";
import theme from "../../shared/theme.json";
import "./globals.css";

export const metadata: Metadata = {
  title: "PharmaRadar · Sothema",
  description: "Cockpit marketing des observations terrain Sothema.",
};

const themeStyle = {
  "--pr-night": theme.colors.night,
  "--pr-bright": theme.colors.bright,
  "--pr-pale": theme.colors.pale,
  "--pr-canvas": theme.colors.canvas,
  "--pr-surface": theme.colors.surface,
  "--pr-border": theme.colors.border,
  "--pr-text": theme.colors.text,
  "--pr-critical": theme.colors.critical,
  "--pr-high": theme.colors.high,
  "--pr-opportunity": theme.colors.opportunity,
} as CSSProperties;

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="fr">
      <body style={themeStyle}>{children}</body>
    </html>
  );
}
