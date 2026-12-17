import type { Metadata } from "next";
import { ManageBooking } from "../../../components/booking/ManageBooking";

export const metadata: Metadata = { title: "Your booking", robots: { index: false, follow: false } };

export default async function ManagePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ t?: string }> }) {
  const { id } = await params;
  const { t } = await searchParams;
  return <ManageBooking id={id} token={t ?? ""} />;
}
