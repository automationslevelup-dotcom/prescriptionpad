import { headers } from "next/headers";

/**
 * Tenant = one astrologer. The tenant is the sub-domain of the request
 * (pandit-sharma.yoursite.com). middleware.ts resolves it from the Host header and
 * forwards it in this header; any client-supplied value is overwritten there.
 */
export const TENANT_HEADER = "x-tenant";

export const SLUG_RE = /^[a-z][a-z0-9-]{2,29}$/;
export const RESERVED_SLUGS = new Set([
  "www", "app", "api", "owner", "admin", "join", "login", "mail", "ftp", "static", "assets", "cdn", "dashboard",
  "support", "help", "billing", "pay", "payment", "status", "blog", "docs", "demo", "test", "staging", "root", "platform", "_platform",
]);

export function validSlug(s: string): boolean {
  return SLUG_RE.test(s) && !s.endsWith("-") && !s.includes("--") && !RESERVED_SLUGS.has(s);
}

/** Slug of the current request's tenant, or null on the root domain / outside a request. */
export async function currentTenant(): Promise<string | null> {
  try {
    const v = (await headers()).get(TENANT_HEADER);
    return v && SLUG_RE.test(v) ? v : null;
  } catch {
    return null; // called outside a request (tests, build)
  }
}

/** Root domain the platform lives on, without port — e.g. "yoursite.com" or "localhost". */
export function rootHostname(): string {
  return (process.env.ROOT_DOMAIN || "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/:\d+$/, "");
}
/** Root domain including port when one is configured (used to build links). */
export function rootHostWithPort(): string {
  return (process.env.ROOT_DOMAIN || "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
}

/** Public origin of a request, built from the Host header (req.url can show an internal host behind proxies / in dev). */
export function requestOrigin(req: Request): string {
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host") || new URL(req.url).host;
  const proto = (req.headers.get("x-forwarded-proto") || new URL(req.url).protocol.replace(":", "")).split(",")[0].trim();
  return `${proto}://${host}`;
}
