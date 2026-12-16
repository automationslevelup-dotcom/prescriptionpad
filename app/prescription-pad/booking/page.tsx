import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { COOKIE_NAME, verifyToken } from "@/lib/auth";
import { requireFeaturePage } from "@/lib/featureGuard";
import { BookingSetup } from "../../components/booking/BookingSetup";

export const metadata: Metadata = {
  title: "Booking Page",
  robots: { index: false, follow: false },
};

export default async function BookingAdminPage() {
  const token = (await cookies()).get(COOKIE_NAME)?.value;
  if (!(await verifyToken(token))) redirect("/rx-login?next=/prescription-pad/booking");
  await requireFeaturePage("booking");
  return <BookingSetup />;
}
