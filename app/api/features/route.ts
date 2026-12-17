import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { COOKIE_NAME, verifyToken } from "@/lib/auth";
import { allowedFeatures } from "@/lib/featureGuard";

export const dynamic = "force-dynamic";

/** Polled by the open pad every few seconds: 401 = signed out / suspended / deleted, otherwise the unlocked features. */
export async function GET() {
  const token = (await cookies()).get(COOKIE_NAME)?.value;
  if (!(await verifyToken(token))) return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: { "Cache-Control": "no-store" } });
  return NextResponse.json({ features: await allowedFeatures() }, { headers: { "Cache-Control": "no-store" } });
}
