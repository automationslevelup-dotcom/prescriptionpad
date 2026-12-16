import { NextResponse } from "next/server";
import { ASSET_KINDS, ASSET_MIME, getAsset, putAsset, removeAsset, type AssetKind } from "@/lib/branding";
import { requireAuth } from "@/lib/astro/guard";
import { currentTenant, requestOrigin } from "@/lib/tenant";

export const dynamic = "force-dynamic";

const kindOf = (s: string): AssetKind | null => (ASSET_KINDS as string[]).includes(s) ? (s as AssetKind) : null;

/** Public (the PDF generator runs in the browser and the booking page shows the photo). */
export async function GET(req: Request, ctx: { params: Promise<{ kind: string }> }) {
  const kind = kindOf((await ctx.params).kind);
  if (!kind) return new NextResponse("Not found", { status: 404 });
  const bytes = await getAsset(kind);
  if (!bytes) {
    // no letterhead uploaded yet → neutral starter letterhead; photo / signature simply don't exist
    // the original single-astrologer site (root domain) keeps using the files in /public
    const legacy = !(await currentTenant());
    if (kind === "letterhead") return NextResponse.redirect(new URL(legacy ? "/prescription/letterhead.jpg" : "/prescription/letterhead-default.jpg", requestOrigin(req)), 307);
    if (kind === "photo" && legacy) return NextResponse.redirect(new URL("/prescription/astrologer.jpg", requestOrigin(req)), 307);
    return new NextResponse("Not found", { status: 404 });
  }
  const versioned = new URL(req.url).searchParams.has("v"); // ?v=<stamp> changes whenever the file does
  return new NextResponse(new Uint8Array(bytes), {
    headers: { "Content-Type": ASSET_MIME[kind], "Cache-Control": versioned ? "public, max-age=31536000, immutable" : "no-store" },
  });
}

/** Body: raw image bytes (Content-Type image/jpeg or image/png). The browser converts + resizes first. */
export async function PUT(req: Request, ctx: { params: Promise<{ kind: string }> }) {
  const denied = await requireAuth();
  if (denied) return denied;
  const kind = kindOf((await ctx.params).kind);
  if (!kind) return NextResponse.json({ error: "Unknown image" }, { status: 404 });
  try {
    const v = await putAsset(kind, Buffer.from(await req.arrayBuffer()));
    return NextResponse.json({ ok: true, v });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Upload failed" }, { status: 400 });
  }
}

export async function DELETE(_req: Request, ctx: { params: Promise<{ kind: string }> }) {
  const denied = await requireAuth();
  if (denied) return denied;
  const kind = kindOf((await ctx.params).kind);
  if (!kind) return NextResponse.json({ error: "Unknown image" }, { status: 404 });
  await removeAsset(kind);
  return NextResponse.json({ ok: true });
}
