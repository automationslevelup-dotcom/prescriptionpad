import { NextResponse, type NextRequest } from "next/server";

/**
 * Resolves the astrologer ("tenant") from the sub-domain and hands it to the app in the
 * x-tenant header. ROOT_DOMAIN = the domain you sell on (e.g. yoursite.com, or localhost:3000
 * in development). pandit-sharma.yoursite.com → tenant "pandit-sharma".
 * Any x-tenant sent by a browser is thrown away first, so it can't be forged.
 */
const RESERVED = new Set(["www", "app", "api", "owner", "admin", "join", "mail"]);

export function middleware(req: NextRequest) {
  const headers = new Headers(req.headers);
  headers.delete("x-tenant");

  const root = (process.env.ROOT_DOMAIN || "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/:\d+$/, "");
  const host = (req.headers.get("host") || "").toLowerCase().replace(/:\d+$/, "");
  let tenant: string | null = null;
  if (root && host.endsWith("." + root)) {
    const sub = host.slice(0, -(root.length + 1));
    if (sub && !sub.includes(".") && !RESERVED.has(sub)) tenant = sub;
  }
  if (tenant) headers.set("x-tenant", tenant);

  const p = req.nextUrl.pathname;
  // owner + sign-up screens exist only on the root domain
  if (tenant && (p.startsWith("/owner") || p.startsWith("/join") || p.startsWith("/api/owner") || p.startsWith("/api/join"))) {
    return NextResponse.rewrite(new URL("/_not-found", req.url), { status: 404 });
  }
  return NextResponse.next({ request: { headers } });
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|fonts/|icons/|sw\\.js|offline\\.html|prescription/|.*\\.(?:png|jpg|jpeg|svg|ico|webp|ttf|woff2?)$).*)"],
};
