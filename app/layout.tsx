import type { Metadata, Viewport } from "next";
import "./globals.css";
import { readCollection } from "@/lib/contentRepo";
import type { CollectionKey } from "@/lib/cms";
import { CollectionsProvider } from "@/lib/collectionsContext";
import { BrandProvider } from "@/lib/brandContext";
import { getBranding } from "@/lib/branding";
import { allowedFeatures } from "@/lib/featureGuard";
import { currentTenant } from "@/lib/tenant";
import RegisterSW from "./components/RegisterSW";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function generateMetadata(): Promise<Metadata> {
  const b = await getBranding();
  return {
    title: { default: `${b.brandName} | Prescription Pad`, template: `%s | ${b.brandName}` },
    description: `Secure prescription pad workspace for ${b.brandName}.`,
    robots: { index: false, follow: false },
    manifest: "/manifest.webmanifest",
    icons: { icon: "/icons/icon-192.png", apple: "/icons/apple-touch-icon.png" },
    appleWebApp: { capable: true, title: b.brandName, statusBarStyle: "black-translucent" },
    other: { "mobile-web-app-capable": "yes" },
  };
}
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#8d2525" };

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const keys: CollectionKey[] = [
    "planetRemedies", "anushthan", "gemstones", "miscRemedies", "remedyCounts",
    "carats", "gemGrades", "padSections", "padLabels", "remedyCategories",
  ];
  const pairs = await Promise.all(keys.map(async (key) => [key, await readCollection(key)] as const));
  const value = Object.fromEntries(pairs);
  const [brand, features, tenant] = await Promise.all([getBranding(), allowedFeatures(), currentTenant()]);
  return <html lang="en"><body><RegisterSW /><BrandProvider live={!!tenant} value={{ brandName: brand.brandName, astrologerName: brand.astrologerName, features }}><CollectionsProvider value={value}>{children}</CollectionsProvider></BrandProvider></body></html>;
}
