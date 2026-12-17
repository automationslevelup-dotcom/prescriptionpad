import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { COOKIE_NAME, verifyToken } from "@/lib/auth";
import { requireFeaturePage } from "@/lib/featureGuard";
import { AstroModules } from "../../components/astro/AstroModules";

export const metadata: Metadata = {
  title: "Advanced Astrology",
  robots: { index: false, follow: false },
};

export default async function AstroPage() {
  const token = (await cookies()).get(COOKIE_NAME)?.value;
  if (!(await verifyToken(token))) redirect("/rx-login?next=/prescription-pad/astro");
  await requireFeaturePage("advanced");
  return <AstroModules />;
}
