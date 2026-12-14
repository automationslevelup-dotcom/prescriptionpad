import { CITIES } from "@/lib/calculators";

/**
 * Birth-place lookup shared by the /api/places route (search-as-you-type), the
 * /api/kundli route (resolving a saved place name) and the PlaceInput component
 * (instant local matches). Nothing in here touches Node-only APIs.
 */
export interface PlaceHit {
  /** text stored in the "birth place" field and printed on the PDF */
  label: string;
  name: string;
  /** grey second line in the dropdown: district · state · country */
  sub: string;
  lat: number;
  lon: number;
  /** IANA timezone, e.g. Asia/Kolkata — the UTC offset is worked out for the birth date */
  tz: string;
  cc: string;
  local?: boolean;
  pop?: number;
}

/** lower-case, strip Latin accents, keep letters/marks/digits (so Devanagari survives) */
export const norm = (s: string) =>
  s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^\p{L}\p{M}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();

const IN = "IN";

/** Instant matches from the built-in CITIES list (no network). */
export function localMatches(q: string, max = 5): PlaceHit[] {
  const n = norm(q);
  if (n.length < 2) return [];
  const scored: { c: (typeof CITIES)[number]; s: number }[] = [];
  for (const c of CITIES) {
    const cn = norm(c.name);
    const s = cn === n ? 0 : cn.startsWith(n) ? 1 : cn.split(" ").some((w) => w.startsWith(n)) ? 2 : cn.includes(n) ? 3 : -1;
    if (s >= 0) scored.push({ c, s });
  }
  return scored
    .sort((a, b) => a.s - b.s || a.c.name.length - b.c.name.length)
    .slice(0, max)
    .map(({ c }) => ({ label: c.name, name: c.name, sub: "India", lat: c.lat, lon: c.lon, tz: "Asia/Kolkata", cc: IN, local: true }));
}

/* ---------------- remote providers (server side only) ---------------- */
interface OMResult { id: number; name: string; latitude: number; longitude: number; country_code?: string; country?: string; admin1?: string; admin2?: string; timezone?: string; population?: number }

const related = (a: string, b: string) => { const x = norm(a), y = norm(b); return !!x && !!y && (x.startsWith(y) || y.startsWith(x)); };

function makeLabel(name: string, admin2: string | undefined, admin1: string | undefined, country: string | undefined, cc: string) {
  const parts = [name];
  if (admin2 && !related(admin2, name)) parts.push(admin2);
  if (admin1 && !related(admin1, name)) parts.push(admin1);
  if (cc !== IN && country) parts.push(country);
  return parts.join(", ");
}

async function openMeteo(q: string): Promise<PlaceHit[]> {
  const lang = /[\u0900-\u097F]/.test(q) ? "hi" : "en";
  const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=15&language=${lang}&format=json`, { signal: AbortSignal.timeout(4500), next: { revalidate: 86400 } });
  if (!r.ok) throw new Error(`open-meteo ${r.status}`);
  const j = (await r.json()) as { results?: OMResult[] };
  return (j.results ?? []).map((x) => {
    const cc = (x.country_code || "").toUpperCase();
    return {
      label: makeLabel(x.name, x.admin2, x.admin1, x.country, cc),
      name: x.name,
      sub: [x.admin2 && !related(x.admin2, x.name) ? x.admin2 : "", x.admin1, x.country].filter(Boolean).join(" · "),
      lat: x.latitude, lon: x.longitude, tz: x.timezone || (cc === IN ? "Asia/Kolkata" : "UTC"), cc, pop: x.population ?? 0,
    };
  });
}

interface NomResult { lat: string; lon: string; name?: string; display_name: string; address?: Record<string, string> }
async function nominatim(q: string): Promise<PlaceHit[]> {
  const r = await fetch(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(q)}&format=jsonv2&addressdetails=1&limit=8&countrycodes=in&accept-language=en`, {
    headers: { "User-Agent": "prescription-pad/1.0 (astrology prescription pad)" }, signal: AbortSignal.timeout(4500), next: { revalidate: 86400 },
  });
  if (!r.ok) throw new Error(`nominatim ${r.status}`);
  const arr = (await r.json()) as NomResult[];
  return arr.map((x) => {
    const a = x.address ?? {};
    const name = a.city || a.town || a.village || a.hamlet || a.suburb || x.name || x.display_name.split(",")[0];
    const d = a.state_district || a.county;
    return { label: makeLabel(name, d, a.state, "India", IN), name, sub: [d && !related(d, name) ? d : "", a.state, "India"].filter(Boolean).join(" · "), lat: Number(x.lat), lon: Number(x.lon), tz: "Asia/Kolkata", cc: IN, pop: 0 };
  });
}

const rank = (h: PlaceHit) => (h.cc === IN ? 1e12 : 0) + (h.pop ?? 0);

/** Search-as-you-type: local matches first (instant), then worldwide results with India ranked on top. */
export async function searchPlaces(q: string): Promise<{ results: PlaceHit[]; degraded: boolean }> {
  const local = localMatches(q, 4);
  let remote: PlaceHit[] = [];
  let degraded = false;
  try { remote = await openMeteo(q); } catch { degraded = true; }
  if (!remote.length) { try { remote = await nominatim(q); degraded = false; } catch { /* keep degraded flag from first failure */ } }
  remote.sort((a, b) => rank(b) - rank(a));
  const out = [...local];
  for (const h of remote) {
    if (out.some((o) => norm(o.name) === norm(h.name) && Math.abs(o.lat - h.lat) < 0.6 && Math.abs(o.lon - h.lon) < 0.6)) continue;
    if (out.some((o) => o.label === h.label && Math.abs(o.lat - h.lat) < 0.05 && Math.abs(o.lon - h.lon) < 0.05)) continue;
    out.push(h);
    if (out.length >= 8) break;
  }
  return { results: out, degraded: degraded && !out.length };
}

/**
 * Resolve a stored place text ("Kanpur", "Rampur, Bareilly, Uttar Pradesh") to coordinates.
 * Returns null when nothing is found — the caller must show an error, never guess a city.
 */
export async function resolvePlace(text: string): Promise<PlaceHit | null> {
  const t = text.trim();
  if (!t) return null;
  const exact = CITIES.find((c) => norm(c.name) === norm(t));
  if (exact) return { label: exact.name, name: exact.name, sub: "India", lat: exact.lat, lon: exact.lon, tz: "Asia/Kolkata", cc: IN, local: true };
  const [head, ...hint] = t.split(",").map((s) => s.trim()).filter(Boolean);
  const { results } = await searchPlaces(head);
  const pool = results.filter((h) => norm(h.name) === norm(head));
  const cands = pool.length ? pool : results;
  if (!cands.length) return null;
  const hintTokens = norm(hint.join(" ")).split(" ").filter(Boolean);
  const score = (h: PlaceHit) => { const s = norm(`${h.sub} ${h.label}`); return hintTokens.filter((w) => s.includes(w)).length; };
  return [...cands].sort((a, b) => score(b) - score(a))[0];
}

/** UTC offset (hours) of an IANA timezone at a given local wall-clock time. null if the zone is unknown. */
export function tzOffsetHours(tz: string, y: number, m: number, d: number, hh: number, mm: number): number | null {
  try {
    const f = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "longOffset", hour: "numeric" });
    const off = (t: number): number | null => {
      const v = f.formatToParts(new Date(t)).find((p) => p.type === "timeZoneName")?.value ?? "";
      const mt = /GMT(?:([+\-\u2212])(\d{1,2})(?::?(\d{2}))?)?/.exec(v);
      if (!mt) return null;
      if (!mt[1]) return 0;
      return (mt[1] === "+" ? 1 : -1) * (Number(mt[2]) + Number(mt[3] || 0) / 60);
    };
    const wall = Date.UTC(y, m - 1, d, hh, mm);
    const o = off(wall);
    if (o == null) return null;
    return off(wall - o * 3600000) ?? o;
  } catch { return null; }
}
