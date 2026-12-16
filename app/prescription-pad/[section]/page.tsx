import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { COOKIE_NAME, verifyToken } from "@/lib/auth";
import { requireFeaturePage } from "@/lib/featureGuard";
import { SectionPage } from "../../components/astro/SectionPage";

// kept here (not imported from the client component) so the server can read it
const SECTION_KEYS = ["chart", "yog", "ashtakvarg", "dasha", "dosha", "kp", "muhurat", "jaimini", "booking", "plans"];

export const metadata: Metadata = { title: "Astro Tools", robots: { index: false, follow: false } };

export default async function AstroSectionPage({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  if (!SECTION_KEYS.includes(section)) notFound();
  const token = (await cookies()).get(COOKIE_NAME)?.value;
  if (!(await verifyToken(token))) redirect(`/rx-login?next=/prescription-pad/${section}`);
  const need = section === "booking" ? "booking" : section === "calendar" ? "calendar" : section === "client-hub" ? "clientHub" : section === "earnings" ? "earnings" : section === "plans" ? null : "astro";
  if (need) await requireFeaturePage(need);
  return <SectionPage section={section} />;
}
