import { applyFrame, COMPACT, type Frame } from "./frame";
import { PAGE, ABOUT_PAGE, SIGNATURE, ACCENT, BANNER, BOX_STYLE, SECTION_HEADING_COLOR } from "./config";

/**
 * Browser-side: fetch the astrologer's branding once and point the PDF generators at
 * their own letterhead / photo / signature / About text. The generators read PAGE,
 * ABOUT_PAGE and SIGNATURE from config.ts, so we update those objects in place.
 * Every PDF function awaits brandingReady() first, so a PDF never uses stale defaults.
 */
interface BrandingDto {
  accent?: string; frame?: Frame | null; astrologerName: string; subheading: string; tagline: string; paragraphs: string[];
  v: { letterhead: number | null; photo: number | null; signature: number | null };
}

let ready: Promise<void> | null = null;

const hex = (h: string) => (/^#[0-9a-f]{6}$/i.test(h) ? [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) : null);
const ORIGINAL = { accent: { ...ACCENT }, from: { ...BANNER.from }, to: { ...BANNER.to }, box: { ...BOX_STYLE.borderColor }, head: { ...SECTION_HEADING_COLOR } };
const set = (t: { r: number; g: number; b: number }, c: number[]) => { t.r = c[0]; t.g = c[1]; t.b = c[2]; };

/** Recolour headings / banners / table headers. Empty or invalid = the original maroon. */
function applyAccent(h: string | undefined) {
  const c = hex(h || "");
  if (!c) {
    set(ACCENT, [ORIGINAL.accent.r, ORIGINAL.accent.g, ORIGINAL.accent.b]);
    set(BANNER.from, [ORIGINAL.from.r, ORIGINAL.from.g, ORIGINAL.from.b]); set(BANNER.to, [ORIGINAL.to.r, ORIGINAL.to.g, ORIGINAL.to.b]);
    set(BOX_STYLE.borderColor, [ORIGINAL.box.r, ORIGINAL.box.g, ORIGINAL.box.b]); set(SECTION_HEADING_COLOR, [ORIGINAL.head.r, ORIGINAL.head.g, ORIGINAL.head.b]);
    return;
  }
  const mix = (k: number) => c.map((v) => Math.min(1, Math.max(0, v * k)));
  set(ACCENT, mix(0.9)); set(BANNER.from, mix(0.75)); set(BANNER.to, mix(1.15)); set(BOX_STYLE.borderColor, mix(1)); set(SECTION_HEADING_COLOR, mix(1));
}

export function applyBranding(b: BrandingDto) {
  applyAccent(b.accent);
  const custom = !!b.v?.letterhead;
  applyFrame(custom ? b.frame : null);
  COMPACT.on = custom; // own letterhead → compact single-page prescription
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
