import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { COOKIE_NAME, verifyToken } from "@/lib/auth";
import { BookingSetup } from "../../components/booking/BookingSetup";

export const metadata: Metadata = {
  title: "Booking Page — Jyotish Studio",
  robots: { index: false, follow: false },
};

export default async function BookingAdminPage() {
  const token = (await cookies()).get(COOKIE_NAME)?.value;
  if (!verifyToken(token)) redirect("/rx-login?next=/prescription-pad/booking");
  return <BookingSetup />;
}
