import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getPublicProfile } from "@/lib/booking/service";
import { BookingFlow } from "../../components/booking/BookingFlow";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const p = await getPublicProfile((await params).slug);
  if (!p) return { title: "Booking page", robots: { index: false } };
  return {
    title: `Book a consultation with ${p.name}`,
    description: p.bio ? p.bio.slice(0, 150) : `Book a consultation with ${p.name} — pick a service, choose a time and pay online.`,
  };
}

export default async function BookPage({ params }: { params: Promise<{ slug: string }> }) {
  const profile = await getPublicProfile((await params).slug);
  if (!profile) notFound();
  return <BookingFlow profile={profile} />;
}
