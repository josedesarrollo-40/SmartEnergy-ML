import type { MetadataRoute } from "next";

// Web App Manifest. Next lo sirve en /manifest.webmanifest y lo enlaza solo.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "SmartEnergy ML",
    short_name: "SmartEnergy",
    description:
      "Plataforma de análisis y predicción del consumo eléctrico residencial.",
    lang: "es",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#faf8f5",
    theme_color: "#f97316",
    categories: ["utilities", "productivity"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Registrar lectura", url: "/lecturas", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Analítica", url: "/analitica", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
