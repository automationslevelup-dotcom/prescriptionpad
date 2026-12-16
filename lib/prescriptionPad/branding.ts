import { PAGE, ABOUT_PAGE, SIGNATURE } from "./config";

/**
 * Browser-side: fetch the astrologer's branding once and point the PDF generators at
 * their own letterhead / photo / signature / About text. The generators read PAGE,
 * ABOUT_PAGE and SIGNATURE from config.ts, so we update those objects in place.
 * Every PDF function awaits brandingReady() first, so a PDF never uses stale defaults.
 */
interface BrandingDto {
  astrologerName: string; subheading: string; tagline: string; paragraphs: string[];
  v: { letterhead: number | null; photo: number | null; signature: number | null };
}

let ready: Promise<void> | null = null;

export function applyBranding(b: BrandingDto) {
  const q = (v: number | null) => (v ? `?v=${v}` : "");
  PAGE.backgroundImagePath = `/api/branding/asset/letterhead${q(b.v?.letterhead ?? null)}`;
  ABOUT_PAGE.photoPath = b.v?.photo ? `/api/branding/asset/photo${q(b.v.photo)}` : "/api/branding/asset/photo";
  SIGNATURE.path = b.v?.signature ? `/api/branding/asset/signature${q(b.v.signature)}` : "/api/branding/asset/signature";
  if (b.subheading) ABOUT_PAGE.subheading = b.subheading;
  if (b.tagline) ABOUT_PAGE.tagline = b.tagline;
  if (Array.isArray(b.paragraphs) && b.paragraphs.length) ABOUT_PAGE.paragraphs = b.paragraphs;
}

export function brandingReady(force = false): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (!ready || force) {
    ready = fetch("/api/branding", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((b) => { if (b) applyBranding(b); })
      .catch(() => { ready = null; }); // retry next time
  }
  return ready;
}
