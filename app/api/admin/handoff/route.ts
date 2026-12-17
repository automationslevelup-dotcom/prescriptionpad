import { NextResponse } from "next/server";
import { createToken, readHandoff, COOKIE_NAME, COOKIE_MAX_AGE } from "@/lib/auth";
import { currentTenant, requestOrigin } from "@/lib/tenant";

export const dynamic = "force-dynamic";

/** Right after sign-up the join page sends the astrologer here (on THEIR sub-domain) with a 2-minute signed token. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const slug = readHandoff(url.searchParams.get("t") || "");
  const tenant = await currentTenant();
  const next = url.searchParams.get("next") || "/prescription-pad/branding?first=1";
  const origin = requestOrigin(req);
  const dest = new URL(next.startsWith("/prescription-pad") ? next : "/prescription-pad/dashboard", origin);
  if (!slug || slug !== tenant) return NextResponse.redirect(new URL("/rx-login", origin));
  const proto = (req.headers.get("x-forwarded-proto") || url.protocol.replace(":", "")).split(",")[0].trim();
  const res = NextResponse.redirect(dest);
  res.cookies.set(COOKIE_NAME, createToken(slug), { httpOnly: true, sameSite: "lax", path: "/", maxAge: COOKIE_MAX_AGE, secure: proto === "https" });
  return res;
}
