import path from "path";
import { promises as realFs } from "fs";
import { computeKundli } from "./vedic";
import { currentTenant } from "./tenant";

/**
 * DEMO MODE (default ON so the showcase works with zero configuration).
 * - No database needed: everything lives in server memory, pre-seeded with sample clients.
 * - Login is demo / demo123 unless ADMIN_USERNAME / ADMIN_PASSWORD are set.
 * Set DEMO_MODE=false (and MONGODB_URI, ADMIN_*) for a real client deployment.
 * Memory resets whenever the serverless instance restarts. That is fine for a demo.
 */
export const DEMO = (process.env.DEMO_MODE ?? "true").toLowerCase() !== "false";
export const DEMO_USER = "demo";
export const DEMO_PASS = "demo123";

type Mem = Map<string, string>;
const g = globalThis as unknown as { __demoMem?: Mem };
const mem: Mem = g.__demoMem ?? (g.__demoMem = new Map());

const day = 86400000;
function seedFor(file: string): string | null {
  const base = path.basename(file);
  if (base === "consultations.json") return JSON.stringify(buildConsultations(), null, 2);
  if (base === "clientProfiles.json") return JSON.stringify(buildProfiles(), null, 2);
  return null;
}

const PEOPLE = [
  { name: "Aarav Mehta", mobile: "9810000001", gender: "पुरुष", dob: "1992-03-14", tob: "06:45", place: "Delhi", lat: 28.6139, lon: 77.209, ago: 0, dasha: ["शनि", "बुध", "केतु"], dosha: "मांगलिक नहीं", yog: "गजकेसरी योग" },
  { name: "Priya Nair", mobile: "9820000002", gender: "महिला", dob: "1995-11-02", tob: "21:10", place: "Mumbai", lat: 19.076, lon: 72.8777, ago: 1, dasha: ["शुक्र", "सूर्य", "चंद्र"], dosha: "कालसर्प दोष", yog: "हंस योग" },
  { name: "Rohan Verma", mobile: "9830000003", gender: "पुरुष", dob: "1988-07-25", tob: "14:20", place: "Jaipur", lat: 26.9124, lon: 75.7873, ago: 3, dasha: ["गुरु", "शनि", "बुध"], dosha: "मांगलिक", yog: "बुधादित्य योग" },
  { name: "Sneha Iyer", mobile: "9840000004", gender: "महिला", dob: "1999-01-19", tob: "04:55", place: "Chennai", lat: 13.0827, lon: 80.2707, ago: 6, dasha: ["बुध", "केतु", "शुक्र"], dosha: "पितृ दोष", yog: "मालव्य योग" },
  { name: "Karan Malhotra", mobile: "9850000005", gender: "पुरुष", dob: "1985-09-08", tob: "11:30", place: "Chandigarh", lat: 30.7333, lon: 76.7794, ago: 9, dasha: ["राहु", "गुरु", "शनि"], dosha: "शनि साढ़ेसाती", yog: "रुचक योग" },
];

function buildConsultations() {
  return PEOPLE.map((p, i) => {
    const [y, m, d] = p.dob.split("-").map(Number);
    const [hh, mm] = p.tob.split(":").map(Number);
    let kundali: unknown = null;
    try { kundali = computeKundli({ day: d, month: m, year: y, hour: hh, min: mm, lat: p.lat, lon: p.lon, tzone: 5.5 }); } catch { /* sample works without chart */ }
    return {
      id: `rx_demo_${i + 1}`,
      patientName: p.name, mobile: p.mobile, gender: p.gender, dob: p.dob, tob: p.tob, place: p.place,
      astrologer: "Jyotish Studio",
      mahadasha: p.dasha[0], antardasha: p.dasha[1], pratyantar: p.dasha[2], dosha: p.dosha, yog: p.yog,
      kundali,
      rows: [
        { planet: "सूर्य", remedies: ["रविवार को सूर्य को जल अर्पित करें", "आदित्य हृदय स्तोत्र का पाठ"], notes: "प्रातः काल सूर्योदय के समय" },
        { planet: "शनि", remedies: ["शनिवार को सरसों के तेल का दीपक", "गरीबों को काले तिल का दान"], notes: "शनिवार का व्रत उत्तम रहेगा" },
      ],
      gemstones: [{ planet: "गुरु", stone: "पुखराज (Yellow Sapphire)", weight: "5 रत्ती", metal: "सोना", finger: "तर्जनी", day: "गुरुवार", mantra: "ॐ बृं बृहस्पतये नमः" }],
      anushthan: [{ title: "नवग्रह शांति पूजा", purpose: "ग्रह दोष शांति", dakshina: "सामर्थ्य अनुसार" }],
      notes: "Sample consultation for demonstration only.",
      createdAt: new Date(Date.now() - p.ago * day - i * 600000).toISOString(),
    };
  });
}

function buildProfiles() {
  const key = (m: string) => m.replace(/\D/g, "");
  const now = new Date().toISOString();
  return {
    [key(PEOPLE[0].mobile)]: { key: key(PEOPLE[0].mobile), tags: ["VIP", "Career"], notes: "Prefers evening calls. Interested in career timing.", family: [
      { id: "fm_demo_1", name: "Neha Mehta", relation: "Spouse", gender: "महिला", dob: "1994-06-21", tob: "09:15", place: "Delhi", mobile: "", notes: "" },
    ], updatedAt: now },
    [key(PEOPLE[1].mobile)]: { key: key(PEOPLE[1].mobile), tags: ["Marriage"], notes: "Kundali milan pending.", family: [], updatedAt: now },
  };
}

/** Same surface as fs.promises for the calls this app makes; memory in demo mode, disk otherwise. */
/** TENANT ISOLATION for the JSON-file store: data/x.json → data/<tenant>/x.json.
 *  data/_platform (owner data) is never rewritten. Demo seed data is only for the root domain. */
const DATA_ROOT = path.join(process.cwd(), "data") + path.sep;
async function scoped(file: string): Promise<string> {
  const t = await currentTenant();
  if (!t || !file.startsWith(DATA_ROOT)) return file;
  const rel = file.slice(DATA_ROOT.length);
  if (rel.startsWith("_platform" + path.sep)) return file;
  return path.join(DATA_ROOT, t, rel);
}

export const fs = {
  async readFile(file: string, enc: "utf8"): Promise<string> {
    const isRoot = !(await currentTenant());
    file = await scoped(file);
    if (!DEMO) return realFs.readFile(file, enc);
    if (!mem.has(file)) {
      const seeded = isRoot ? seedFor(file) : null;
      if (seeded != null) mem.set(file, seeded);
    }
    const v = mem.get(file);
    if (v == null) { const e = new Error("ENOENT") as NodeJS.ErrnoException; e.code = "ENOENT"; throw e; }
    return v;
  },
  async writeFile(file: string, data: string, enc: "utf8"): Promise<void> {
    file = await scoped(file);
    if (!DEMO) return realFs.writeFile(file, data, enc);
    mem.set(file, data);
  },
  async mkdir(dir: string, opts?: { recursive?: boolean }): Promise<void> {
    dir = await scoped(dir.endsWith(path.sep) ? dir : dir + path.sep).then((d) => d.replace(/[\\/]$/, ""));
    if (!DEMO) { await realFs.mkdir(dir, opts); }
  },
  async unlink(file: string): Promise<void> {
    file = await scoped(file);
    if (!DEMO) return realFs.unlink(file);
    mem.delete(file);
  },
};
