import { NextResponse } from "next/server";
import { authenticate, createToken, COOKIE_NAME, COOKIE_MAX_AGE, throttled, noteFail, clearFails } from "./auth";
import { currentTenant } from "./tenant";

/** Shared by /api/admin and /api/admin/login. Throttles repeated wrong passwords per IP + site. */
export async function handleLogin(req: Request): Promise<NextResponse> {
  let body: { username?: string; password?: string } = {};
  try { body = await req.json(); } catch { /* ignore */ }
  const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "local";
  const key = `${ip}|${(await currentTenant()) ?? "_"}`;
  if (throttled(key)) return NextResponse.json({ error: "Bahut zyada galat koshish. 10 minute baad dobara try karein." }, { status: 429 });
  if (!body.username || !body.password) return NextResponse.json({ error: "Incorrect username or password" }, { status: 401 });
  const r = await authenticate(body.username, body.password);
  if (!r.ok) {
    if (r.status === 401) noteFail(key);
    return NextResponse.json({ error: r.error }, { status: r.status });
  }
  clearFails(key);
  // `secure` cookies are silently DROPPED by browsers on plain http (e.g. localhost) — only mark secure on real https.
  const proto = (req.headers.get("x-forwarded-proto") || new URL(req.url).protocol.replace(":", "")).split(",")[0].trim();
  const res = NextResponse.json({ ok: true });
  res.cookies.set(COOKIE_NAME, createToken(r.tenant), { httpOnly: true, sameSite: "lax", path: "/", maxAge: COOKIE_MAX_AGE, secure: proto === "https" });
  return res;
}
