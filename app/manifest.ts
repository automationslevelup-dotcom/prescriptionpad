import type { MetadataRoute } from "next";
import { getBranding } from "@/lib/branding";

export const dynamic = "force-dynamic";

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  let name = "Prescription Pad";
  try { name = (await getBranding()).brandName || name; } catch {}
  return {
    id: "/prescription-pad/dashboard",
    name,
    short_name: name.length > 12 ? name.slice(0, 12) : name,
    description: `Secure prescription pad workspace for ${name}.`,
    start_url: "/prescription-pad/dashboard",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#ffffff",
    theme_color: "#8d2525",
    lang: "en",
    categories: ["utilities", "lifestyle"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
