import { kvGet, kvUpdate, kvDelete } from "./kv";
import { currentTenant } from "./tenant";
import { getTenantBySlug } from "./platform/tenants";

/**
 * Per-astrologer branding: name, about-page text, contact lines and three images
 * (letterhead, photo, signature). Stored inside the astrologer's own data.
 */
export interface Branding {
  brandName: string;      // shown in the app + on WhatsApp messages
  astrologerName: string; // printed on the "About the astrologer" page
  subheading: string;
  tagline: string;
  paragraphs: string[];
  phone: string;
  email: string;
  address: string;
  timings: string;
  /** PDF accent colour "#rrggbb"; "" = original maroon */
  accent: string;
  /** version stamps (ms) of uploaded images; null = not uploaded */
  v: { letterhead: number | null; photo: number | null; signature: number | null };
  updatedAt: string;
}
export type AssetKind = "letterhead" | "photo" | "signature";
export const ASSET_KINDS: AssetKind[] = ["letterhead", "photo", "signature"];
export const ASSET_MIME: Record<AssetKind, string> = { letterhead: "image/jpeg", photo: "image/jpeg", signature: "image/png" };
export const ASSET_MAX_BYTES = 3 * 1024 * 1024;

const KEY = "branding";

export function defaultParagraphs(name: string): string[] {
  const n = name || "Your Name";
  return [
    `**${n}** is a Vedic Astrologer and spiritual guide. Edit this introduction from Branding settings and write your own story.`,
    "With **years of experience** in Vedic astrology, the practice combines traditional Jyotish knowledge with a practical approach, helping clients understand their birth chart, running dashas and the remedies that suit them.",
    "Every report is prepared from the client's exact date, time and place of birth, with Lagna, Navamsa and divisional charts, dasha timelines, dosha analysis, gemstone guidance and simple, doable remedies.",
    "The belief is simple: astrology should empower people rather than create fear. Guidance is honest, practical and rooted in classical principles.",
  ];
}

export function defaultBranding(name = ""): Branding {
  return {
    brandName: name || "Prescription Pad",
    astrologerName: name,
    subheading: "Vedic Astrologer | Spiritual Guide",
    tagline: "Clarity  •  Guidance  •  Inner Peace",
    paragraphs: defaultParagraphs(name),
    phone: "", email: "", address: "", timings: "", accent: "",
    v: { letterhead: null, photo: null, signature: null },
    updatedAt: new Date(0).toISOString(),
  };
}

export async function getBranding(): Promise<Branding> {
  const b = await kvGet<Branding>(KEY);
  const base = defaultBranding();
  if (!b) {
    // the root (single-astrologer) site keeps its old look; an astrologer's site starts from their name
    const slug = await currentTenant();
    if (slug) { const t = await getTenantBySlug(slug); if (t) return defaultBranding(t.name); }
    return { ...base, brandName: "Jyotish Studio" };
  }
  return { ...base, ...b, v: { ...base.v, ...(b.v || {}) } };
}

const clip = (s: unknown, n: number) => String(s ?? "").slice(0, n);

export async function saveBranding(input: Partial<Branding>): Promise<Branding> {
  const cur = await getBranding();
  const next: Branding = {
    ...cur,
    brandName: clip(input.brandName ?? cur.brandName, 60).trim() || cur.brandName,
    astrologerName: clip(input.astrologerName ?? cur.astrologerName, 80).trim(),
    subheading: clip(input.subheading ?? cur.subheading, 120),
    tagline: clip(input.tagline ?? cur.tagline, 80),
    paragraphs: Array.isArray(input.paragraphs) ? input.paragraphs.map((p) => clip(p, 900)).filter((p) => p.trim()).slice(0, 8) : cur.paragraphs,
    phone: clip(input.phone ?? cur.phone, 30),
    email: clip(input.email ?? cur.email, 80),
    address: clip(input.address ?? cur.address, 160),
    timings: clip(input.timings ?? cur.timings, 120),
    accent: /^#[0-9a-fA-F]{6}$/.test(String(input.accent ?? cur.accent)) ? String(input.accent ?? cur.accent).toLowerCase() : "",
    updatedAt: new Date().toISOString(),
  };
  await kvUpdate<Branding>(KEY, "tenant", (c) => ({ ...next, v: c?.v ?? cur.v })); // never let a text save clobber image versions
  return next;
}

/* ---- images (stored as base64 inside the astrologer's own data) ---- */
const assetKey = (k: AssetKind) => `asset_${k}`;

export async function getAsset(kind: AssetKind): Promise<Buffer | null> {
  const d = await kvGet<{ b64: string }>(assetKey(kind));
  return d?.b64 ? Buffer.from(d.b64, "base64") : null;
}

const sig = (b: Buffer, kind: AssetKind) =>
  kind === "signature" ? b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 : b.length > 3 && b[0] === 0xff && b[1] === 0xd8;

export async function putAsset(kind: AssetKind, bytes: Buffer): Promise<number> {
  if (bytes.length > ASSET_MAX_BYTES) throw new Error("Image 3 MB se chhoti honi chahiye.");
  if (!sig(bytes, kind)) throw new Error(kind === "signature" ? "Signature PNG honi chahiye." : "Image JPG honi chahiye.");
  const v = Date.now();
  await kvUpdate(assetKey(kind), "tenant", () => ({ b64: bytes.toString("base64") }));
  await kvUpdate<Branding>(KEY, "tenant", async (c) => {
    const b = c ?? (await getBranding());
    return { ...b, v: { ...defaultBranding().v, ...(b.v || {}), [kind]: v } };
  });
  return v;
}

export async function removeAsset(kind: AssetKind): Promise<void> {
  await kvDelete(assetKey(kind));
  await kvUpdate<Branding>(KEY, "tenant", async (c) => {
    const b = c ?? (await getBranding());
    return { ...b, v: { ...defaultBranding().v, ...(b.v || {}), [kind]: null } };
  });
}

/** Public-safe subset (no private data beyond what is printed on prescriptions anyway). */
export function publicBranding(b: Branding) { return b; }
