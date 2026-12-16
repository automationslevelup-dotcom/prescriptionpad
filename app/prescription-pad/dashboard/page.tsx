import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { COOKIE_NAME, verifyToken } from "@/lib/auth";
import { Dashboard } from "../../components/prescription/Dashboard";

export const metadata: Metadata = {
  title: "Dashboard",
  robots: { index: false, follow: false },
};

export default async function DashboardPage() {
  const token = (await cookies()).get(COOKIE_NAME)?.value;
  if (!(await verifyToken(token))) redirect("/rx-login?next=/prescription-pad/dashboard");
  return <Dashboard />;
}
