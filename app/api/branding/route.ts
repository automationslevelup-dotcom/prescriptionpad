import { NextResponse } from "next/server";
import { getBranding, saveBranding } from "@/lib/branding";
import { requireAuth, readJson } from "@/lib/astro/guard";

export const dynamic = "force-dynamic";

/** Public: the login page and PDFs need the name / image versions. */
export async function GET() {
  return NextResponse.json(await getBranding(), { headers: { "Cache-Control": "no-store" } });
}

export async function PUT(req: Request) {
  const denied = await requireAuth();
  if (denied) return denied;
  const b = await readJson(req);
  return NextResponse.json(await saveBranding(b as never));
}
