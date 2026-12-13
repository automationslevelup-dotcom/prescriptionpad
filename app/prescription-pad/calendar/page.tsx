import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { COOKIE_NAME, verifyToken } from "@/lib/auth";
import { CalendarView } from "../../components/prescription/CalendarView";

export const metadata: Metadata = { title: "Calendar — Jyotish Studio", robots: { index: false, follow: false } };

export default async function Page() {
  const token = (await cookies()).get(COOKIE_NAME)?.value;
  if (!verifyToken(token)) redirect("/rx-login?next=/prescription-pad/calendar");
  return <CalendarView />;
}
