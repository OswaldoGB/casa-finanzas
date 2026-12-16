import type { MetadataRoute } from "next";
import { brand } from "@/lib/brand";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: brand.name,
    short_name: brand.name,
    description: brand.description,
    lang: "es",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    background_color: "#11111a",
    theme_color: brand.color,
    icons: [
      { src: "/icons/app-192.png?v=quipu", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/app-512.png?v=quipu", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/app-512.png?v=quipu", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
