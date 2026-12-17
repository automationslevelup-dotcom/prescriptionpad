import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { COOKIE_NAME, verifyToken } from "@/lib/auth";
import { BrandingSettings } from "../../components/prescription/BrandingSettings";

export const metadata: Metadata = { title: "Branding & Letterhead", robots: { index: false, follow: false } };

export default async function BrandingPage() {
  const token = (await cookies()).get(COOKIE_NAME)?.value;
  if (!(await verifyToken(token))) redirect("/rx-login?next=/prescription-pad/branding");
  return <BrandingSettings />;
}
