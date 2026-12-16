import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { COOKIE_NAME, verifyToken } from "@/lib/auth";
import { requireFeaturePage } from "@/lib/featureGuard";
import { AstroAdmin } from "../../../components/astro/AstroAdmin";

export const metadata: Metadata = {
  title: "Advanced Astrology Admin",
  robots: { index: false, follow: false },
};

export default async function AstroAdminPage() {
  const token = (await cookies()).get(COOKIE_NAME)?.value;
  if (!(await verifyToken(token))) redirect("/rx-login?next=/prescription-pad/astro/admin");
  await requireFeaturePage("advanced");
  return <AstroAdmin />;
}
