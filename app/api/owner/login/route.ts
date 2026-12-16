import { NextResponse } from "next/server";
import { checkOwnerCredentials, createToken, isOwnerConfigured, OWNER_COOKIE, COOKIE_MAX_AGE, throttled, noteFail, clearFails } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!isOwnerConfigured()) return NextResponse.json({ error: "Owner login set nahi hai. OWNER_USERNAME, OWNER_PASSWORD aur ADMIN_SECRET environment variables set karein." }, { status: 503 });
  let b: { username?: string; password?: string } = {};
  try { b = await req.json(); } catch { /* ignore */ }
  const key = `owner|${(req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "local"}`;
  if (throttled(key)) return NextResponse.json({ error: "Bahut zyada galat koshish. 10 minute baad try karein." }, { status: 429 });
  if (!checkOwnerCredentials(b.username || "", b.password || "")) { noteFail(key); return NextResponse.json({ error: "Incorrect username or password" }, { status: 401 }); }
  clearFails(key);
  const proto = (req.headers.get("x-forwarded-proto") || new URL(req.url).protocol.replace(":", "")).split(",")[0].trim();
  const res = NextResponse.json({ ok: true });
  res.cookies.set(OWNER_COOKIE, createToken(null, "owner"), { httpOnly: true, sameSite: "lax", path: "/", maxAge: COOKIE_MAX_AGE, secure: proto === "https" });
  return res;
}
