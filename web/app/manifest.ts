import type { MetadataRoute } from "next";
import { fr } from "@/lib/i18n";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: fr.app.name,
    short_name: fr.app.name,
    description: fr.app.description,
    lang: "fr",
    start_url: "/",
    display: "standalone",
    background_color: "#f8fafc",
    theme_color: "#0f766e",
    icons: [
      {
        src: "/icons/app-icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/app-icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/app-icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any",
      },
    ],
  };
}
