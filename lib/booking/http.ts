import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { COOKIE_NAME, verifyToken } from "@/lib/auth";
import { hasFeature } from "@/lib/featureGuard";
import type { FeatureKey } from "@/lib/features";

export class BookingError extends Error {
  constructor(public status: number, message: string, public extra?: Record<string, unknown>) {
    super(message);
  }
}

export async function requireAdmin(...features: FeatureKey[]): Promise<void> {
  const token = (await cookies()).get(COOKIE_NAME)?.value;
  if (!(await verifyToken(token))) throw new BookingError(401, "Please log in again.");
  if (features.length && !(await hasFeature(...features))) throw new BookingError(403, "Yeh feature aapke plan me locked hai.", { locked: features[0] });
}

/** Public booking endpoints: closed while the astrologer's Booking feature is locked. */
export async function requireBookingOpen(): Promise<void> {
  if (!(await hasFeature("booking"))) throw new BookingError(404, "This booking page isn't available.");
}

export async function handle(fn: () => Promise<unknown>): Promise<NextResponse> {
  try {
    return NextResponse.json(await fn(), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof BookingError) return NextResponse.json({ error: e.message, ...(e.extra ?? {}) }, { status: e.status });
    console.error("[booking]", e);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}

export async function readJson<T = Record<string, unknown>>(req: Request): Promise<T> {
  try {
    const b = await req.json();
    if (b && typeof b === "object") return b as T;
  } catch { /* fallthrough */ }
  throw new BookingError(400, "Invalid request.");
}

export function clientIp(req: Request): string {
  return (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "unknown";
}

/** Small in-memory limiter — enough to blunt slot-hoarding from one address. */
const hits = new Map<string, number[]>();
export function rateLimit(key: string, max: number, windowMs: number): void {
  const now = Date.now();
  const arr = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (arr.length >= max) throw new BookingError(429, "Too many attempts. Please wait a few minutes and try again.");
  arr.push(now);
  hits.set(key, arr);
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((t) => now - t < windowMs)) hits.delete(k);
}
