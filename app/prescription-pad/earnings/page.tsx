import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { COOKIE_NAME, verifyToken } from "@/lib/auth";
import { requireFeaturePage } from "@/lib/featureGuard";
import { Earnings } from "../../components/prescription/Earnings";

export const metadata: Metadata = { title: "Earnings", robots: { index: false, follow: false } };

export default async function EarningsPage() {
  const token = (await cookies()).get(COOKIE_NAME)?.value;
  if (!(await verifyToken(token))) redirect("/rx-login?next=/prescription-pad/earnings");
  await requireFeaturePage("earnings");
  return <Earnings />;
}
