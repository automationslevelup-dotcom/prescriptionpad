import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { verifyToken, COOKIE_NAME } from "@/lib/auth";
import { searchPlaces, type PlaceHit } from "@/lib/places";

export const dynamic = "force-dynamic";

// tiny in-memory cache so repeated keystrokes / repeated cities don't hammer the geocoder
const cache = new Map<string, { t: number; v: { results: PlaceHit[]; degraded: boolean } }>();
const TTL = 60 * 60 * 1000;

/** GET /api/places?q=kanp → { ok, results: PlaceHit[], degraded } */
export async function GET(req: Request) {
  const token = (await cookies()).get(COOKIE_NAME)?.value;
  if (!(await verifyToken(token))) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  const q = (new URL(req.url).searchParams.get("q") || "").trim().slice(0, 80);
  if (q.length < 2) return NextResponse.json({ ok: true, results: [], degraded: false });
  const key = q.toLowerCase();
  const hit = cache.get(key);
  if (hit && Date.now() - hit.t < TTL) return NextResponse.json({ ok: true, ...hit.v });
  const v = await searchPlaces(q);
  if (!v.degraded) {
    if (cache.size > 400) cache.delete(cache.keys().next().value as string);
    cache.set(key, { t: Date.now(), v });
  }
  return NextResponse.json({ ok: true, ...v });
}
