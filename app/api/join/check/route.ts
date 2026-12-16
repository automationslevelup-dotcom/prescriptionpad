import { NextResponse } from "next/server";
import { slugTaken } from "@/lib/platform/tenants";
import { validSlug } from "@/lib/tenant";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const slug = (new URL(req.url).searchParams.get("slug") || "").trim().toLowerCase();
  if (!validSlug(slug)) return NextResponse.json({ ok: false, reason: "3–30 letters/numbers/hyphen, letter se shuru" });
  if (await slugTaken(slug)) return NextResponse.json({ ok: false, reason: "Yeh naam le liya gaya hai" });
  return NextResponse.json({ ok: true });
}
