import { NextResponse } from "next/server";
import { completeJoin, getTenantById, isPaid, JoinError } from "@/lib/platform/tenants";
import { createHandoff } from "@/lib/auth";
import { rootHostWithPort } from "@/lib/tenant";

export const dynamic = "force-dynamic";

/** Where the new astrologer's own site lives: https://<slug>.<ROOT_DOMAIN> */
function siteUrl(slug: string, req: Request): string {
  const root = rootHostWithPort() || new URL(req.url).host;
  const proto = (req.headers.get("x-forwarded-proto") || new URL(req.url).protocol.replace(":", "")).split(",")[0].trim();
  return `${proto}://${slug}.${root}`;
}

export async function POST(req: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  let b: Record<string, unknown> = {};
  try { b = await req.json(); } catch { /* ignore */ }
  try {
    const t0 = await getTenantById(token);
    if (!t0) return NextResponse.json({ error: "Yeh link sahi nahi hai." }, { status: 404 });
    if (!isPaid(t0)) return NextResponse.json({ error: "Payment abhi confirm nahi hui hai." }, { status: 402 });
    const t = await completeJoin(token, { slug: String(b.slug || ""), username: String(b.username || ""), password: String(b.password || "") });
    const slug = t.slug!; // branding starts from the astrologer's name automatically (see getBranding)
    const url = siteUrl(slug, req);
    return NextResponse.json({ ok: true, url, go: `${url}/api/admin/handoff?t=${encodeURIComponent(createHandoff(slug))}` });
  } catch (e) {
    if (e instanceof JoinError) return NextResponse.json({ error: e.message }, { status: 400 });
    console.error("[join] failed:", e);
    return NextResponse.json({ error: "Account nahi ban saka. Dobara try karein." }, { status: 500 });
  }
}
