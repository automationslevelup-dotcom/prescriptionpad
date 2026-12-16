/**
 * Booking core — PURE code (no server imports) so the exact same rules run in
 * the admin live-preview, the public page and the API. All times are IST
 * (UTC+05:30, no DST); instants are stored as UTC ISO strings.
 */

export const IST_MIN = 330;
export const CELL_MIN = 15; // every slot occupies whole 15-minute cells
const MIN = 60_000;

/* ---------------- types ---------------- */

export interface BService {
  id: string;
  name: string;
  description: string;
  price: number; // ₹, whole rupees
  durationMin: number; // multiple of 15
}
export interface DayWindow { enabled: boolean; start: string; end: string } // "HH:MM" IST
export interface BCoupon {
  id: string;
  code: string; // upper-case
  type: "percent" | "flat";
  value: number;
  minAmount: number;
  expires: string; // YYYY-MM-DD or ""
  maxUses: number; // 0 = unlimited
  active: boolean;
}
export interface BRules {
  rescheduleHours: number; // reschedule allowed until this many hours before start
  maxReschedules: number;
  fullRefundHours: number; // cancel at least this many hours before → 100 %
  partialRefundHours: number; // cancel at least this many hours before → partialPercent
  partialPercent: number;
  notes: string;
}
export interface BProfile {
  name: string;
  photo: string; // data URL (resized in browser) or ""
  bio: string;
  slug: string;
  whatsapp: string; // astrologer contact shown to clients (digits)
  services: BService[];
  weekly: DayWindow[]; // index 0 = Sunday … 6 = Saturday
  blockedDates: string[]; // YYYY-MM-DD
  holidayUntil?: string; // holiday mode: closed before this date, resumes on it
  slotStepMin: 15 | 30 | 60;
  bufferMin: number;
  minNoticeHours: number;
  horizonDays: number;
  rules: BRules;
  coupons: BCoupon[];
}
/** What the public sees: everything except coupon codes. */
export type PublicProfile = Omit<BProfile, "coupons"> & { hasCoupons: boolean };

export type ApptStatus = "held" | "confirmed" | "cancelled" | "expired";
export interface Appointment {
  id: string;
  token: string; // secret in the reschedule/cancel link
  serviceId: string;
  serviceName: string;
  durationMin: number;
  start: string; // ISO UTC
  end: string;
  cells: string[];
  source?: "online" | "walkin" | "phone" | "referral"; // missing = online
  active: boolean; // true while it occupies its cells (held or confirmed)
  status: ApptStatus;
  holdExpiresAt?: string;
  client: { name: string; phone: string; email: string; dob: string; tob: string; pob: string; note: string };
  price: number;
  discount: number;
  total: number;
  coupon?: string;
  payment: { provider: "cashfree" | "razorpay" | "mock" | "free" | "offline"; method?: string; orderId?: string; paymentId?: string; paidAt?: string };
  rules: BRules; // snapshot at booking time — the client is held to what they agreed to
  reschedules: number;
  history: { from: string; at: string }[];
  refund?: { amount: number; percent: number; status: "none" | "pending" | "processed"; refundId?: string; at: string };
  createdAt: string;
  confirmedAt?: string;
  cancelledAt?: string;
  cancelledBy?: "client" | "astrologer";
}

/* ---------------- time helpers ---------------- */

export function dateKeyIST(ms: number): string {
  return new Date(ms + IST_MIN * MIN).toISOString().slice(0, 10);
}
export function istToMs(date: string, hhmm: string): number {
  const [y, m, d] = date.split("-").map(Number);
  const [h, mi] = hhmm.split(":").map(Number);
  return Date.UTC(y, m - 1, d, h, mi) - IST_MIN * MIN;
}
export function weekdayIST(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}
export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
export function upcomingDates(nowMs: number, days: number): string[] {
  const t = dateKeyIST(nowMs);
  return Array.from({ length: Math.max(1, days) }, (_, i) => addDays(t, i));
}
export function fmtTime(ms: number): string {
  const d = new Date(ms + IST_MIN * MIN);
  let h = d.getUTCHours();
  const m = d.getUTCMinutes();
  const ap = h >= 12 ? "PM" : "AM";
  h = h % 12 || 12;
  return `${h}:${String(m).padStart(2, "0")} ${ap}`;
}
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export function fmtDate(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return `${DAYS[weekdayIST(date)]}, ${d} ${MONTHS[m - 1]}${y !== new Date().getUTCFullYear() ? ` ${y}` : ""}`;
}
export function fmtDateTime(iso: string): string {
  const ms = Date.parse(iso);
  return `${fmtDate(dateKeyIST(ms))} · ${fmtTime(ms)} IST`;
}
export const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

export function cellsFor(startMs: number, minutes: number): string[] {
  const n = Math.max(1, Math.ceil(minutes / CELL_MIN));
  return Array.from({ length: n }, (_, i) => new Date(startMs + i * CELL_MIN * MIN).toISOString());
}

/* ---------------- slots ---------------- */

export interface Slot { start: string; label: string }
type Sched = Pick<BProfile, "weekly" | "blockedDates" | "slotStepMin" | "bufferMin" | "minNoticeHours" | "horizonDays" | "holidayUntil">;

export function generateSlots(p: Sched, svc: Pick<BService, "durationMin">, date: string, nowMs: number, busy: Set<string>): Slot[] {
  if (p.blockedDates.includes(date)) return [];
  if (p.holidayUntil && date < p.holidayUntil) return [];
  const w = p.weekly[weekdayIST(date)];
  if (!w || !w.enabled || !isHHMM(w.start) || !isHHMM(w.end)) return [];
  const winStart = istToMs(date, w.start);
  const winEnd = istToMs(date, w.end);
  const step = p.slotStepMin * MIN;
  const dur = svc.durationMin * MIN;
  const earliest = nowMs + p.minNoticeHours * 3600_000;
  const out: Slot[] = [];
  for (let t = winStart; t + dur <= winEnd; t += step) {
    if (t < earliest) continue;
    if (cellsFor(t, svc.durationMin + p.bufferMin).some((c) => busy.has(c))) continue;
    out.push({ start: new Date(t).toISOString(), label: fmtTime(t) });
  }
  return out;
}

/** Server-side re-check of a chosen start instant (never trust the browser). */
export function isSlotAvailable(p: Sched, svc: Pick<BService, "durationMin">, startIso: string, nowMs: number, busy: Set<string>): boolean {
  const ms = Date.parse(startIso);
  if (!Number.isFinite(ms)) return false;
  const date = dateKeyIST(ms);
  if (!upcomingDates(nowMs, p.horizonDays).includes(date)) return false;
  const canonical = new Date(ms).toISOString();
  return generateSlots(p, svc, date, nowMs, busy).some((s) => s.start === canonical);
}

/* ---------------- price / coupon ---------------- */

export interface Quote { base: number; discount: number; total: number; coupon?: BCoupon; error?: string }

export function quoteFor(svc: Pick<BService, "price">, coupons: BCoupon[], rawCode: string, nowMs: number, usage: Record<string, number> = {}): Quote {
  const base = svc.price;
  const code = (rawCode || "").trim().toUpperCase();
  if (!code) return { base, discount: 0, total: base };
  const c = coupons.find((x) => x.code === code);
  const bad = (error: string): Quote => ({ base, discount: 0, total: base, error });
  if (!c || !c.active) return bad("Invalid coupon code.");
  if (c.expires && nowMs > istToMs(c.expires, "23:59")) return bad("This coupon has expired.");
  if (c.minAmount && base < c.minAmount) return bad(`Minimum order ${inr(c.minAmount)} required for this coupon.`);
  if (c.maxUses && (usage[c.code] ?? 0) >= c.maxUses) return bad("This coupon has been fully redeemed.");
  const raw = c.type === "percent" ? (base * c.value) / 100 : c.value;
  const discount = Math.max(0, Math.min(Math.round(raw), base));
  if (discount <= 0) return bad("This coupon gives no discount on this service.");
  return { base, discount, total: base - discount, coupon: c };
}

/* ---------------- refunds ---------------- */

export function refundPercent(rules: BRules, startIso: string, nowMs: number): number {
  const hours = (Date.parse(startIso) - nowMs) / 3600_000;
  if (hours >= rules.fullRefundHours) return 100;
  if (hours >= rules.partialRefundHours) return rules.partialPercent;
  return 0;
}
export function refundAmount(total: number, percent: number): number {
  return Math.round((total * percent) / 100);
}
export function rulesSummary(r: BRules): string[] {
  const out = [
    `Reschedule free up to ${r.rescheduleHours}h before the session${r.maxReschedules ? ` (max ${r.maxReschedules} time${r.maxReschedules > 1 ? "s" : ""})` : " — rescheduling not offered"}.`,
    `Cancel ${r.fullRefundHours}h or more before: full refund.`,
  ];
  if (r.partialPercent > 0 && r.partialRefundHours < r.fullRefundHours) out.push(`Cancel ${r.partialRefundHours}h–${r.fullRefundHours}h before: ${r.partialPercent}% refund.`);
  out.push(`Cancel later than that: no refund.`);
  if (r.notes.trim()) out.push(r.notes.trim());
  return out;
}

/* ---------------- defaults + sanitising ---------------- */

export function slugify(s: string): string {
  return s.toLowerCase().trim().replace(/[^a-z0-9\s-]/g, "").replace(/\s+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
}
export const RESERVED_SLUGS = ["manage", "api", "admin", "new"];
export const isHHMM = (s: unknown): s is string => typeof s === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
export const isDateKey = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + "T00:00:00Z"));
const uid = (p: string) => `${p}_${Math.random().toString(36).slice(2, 9)}`;

export const DEFAULT_RULES: BRules = {
  rescheduleHours: 6,
  maxReschedules: 2,
  fullRefundHours: 24,
  partialRefundHours: 6,
  partialPercent: 50,
  notes: "",
};

export function defaultProfile(): BProfile {
  return {
    name: "",
    photo: "",
    bio: "",
    slug: "",
    whatsapp: "",
    services: [{ id: uid("svc"), name: "Kundli Consultation", description: "Birth-chart reading and guidance over a call.", price: 1100, durationMin: 30 }],
    weekly: Array.from({ length: 7 }, (_, i) => ({ enabled: i >= 1 && i <= 6, start: "10:00", end: "18:00" })),
    blockedDates: [],
    slotStepMin: 30,
    bufferMin: 0,
    minNoticeHours: 2,
    horizonDays: 30,
    rules: { ...DEFAULT_RULES },
    coupons: [],
  };
}

const clampInt = (v: unknown, lo: number, hi: number, d: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
};
const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const snap15 = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return `${String(h).padStart(2, "0")}:${String(Math.floor(m / 15) * 15).padStart(2, "0")}`;
};

/** Coerce anything the browser sends into a valid profile. Never throws. */
export function sanitizeProfile(input: unknown): BProfile {
  const d = defaultProfile();
  const i = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const arr = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);

  const photo = typeof i.photo === "string" && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(i.photo) && i.photo.length <= 250_000 ? i.photo : "";

  const services = arr<Record<string, unknown>>(i.services).slice(0, 12).map((s) => ({
    id: str(s?.id, 40) || uid("svc"),
    name: str(s?.name, 60),
    description: str(s?.description, 200),
    price: clampInt(s?.price, 0, 500_000, 0),
    durationMin: Math.max(15, Math.round(clampInt(s?.durationMin, 15, 240, 30) / 15) * 15),
  }));

  const wk = arr<Record<string, unknown>>(i.weekly);
  const weekly: DayWindow[] = Array.from({ length: 7 }, (_, n) => {
    const w = wk[n] ?? {};
    const start = isHHMM(w.start) ? snap15(w.start) : d.weekly[n].start;
    const end = isHHMM(w.end) ? snap15(w.end) : d.weekly[n].end;
    return { enabled: Boolean(w.enabled) && start < end, start, end };
  });

  const r = (i.rules && typeof i.rules === "object" ? i.rules : {}) as Record<string, unknown>;
  const fullH = clampInt(r.fullRefundHours, 0, 720, d.rules.fullRefundHours);
  const rules: BRules = {
    rescheduleHours: clampInt(r.rescheduleHours, 0, 720, d.rules.rescheduleHours),
    maxReschedules: clampInt(r.maxReschedules, 0, 10, d.rules.maxReschedules),
    fullRefundHours: fullH,
    partialRefundHours: Math.min(fullH, clampInt(r.partialRefundHours, 0, 720, d.rules.partialRefundHours)),
    partialPercent: clampInt(r.partialPercent, 0, 100, d.rules.partialPercent),
    notes: str(r.notes, 400),
  };

  const seen = new Set<string>();
  const coupons: BCoupon[] = [];
  for (const c of arr<Record<string, unknown>>(i.coupons).slice(0, 30)) {
    const code = str(c?.code, 20).toUpperCase().replace(/[^A-Z0-9_-]/g, "");
    if (!code || seen.has(code)) continue;
    seen.add(code);
    const type = c?.type === "flat" ? "flat" : "percent";
    coupons.push({
      id: str(c?.id, 40) || uid("cpn"),
      code,
      type,
      value: type === "percent" ? clampInt(c?.value, 1, 100, 10) : clampInt(c?.value, 1, 500_000, 100),
      minAmount: clampInt(c?.minAmount, 0, 500_000, 0),
      expires: isDateKey(c?.expires) ? (c!.expires as string) : "",
      maxUses: clampInt(c?.maxUses, 0, 100_000, 0),
      active: c?.active !== false,
    });
  }

  const step = Number(i.slotStepMin);
  return {
    ...(isDateKey(i.holidayUntil) ? { holidayUntil: i.holidayUntil } : {}),
    name: str(i.name, 60),
    photo,
    bio: str(i.bio, 600),
    slug: slugify(str(i.slug, 40)),
    whatsapp: str(i.whatsapp, 20).replace(/\D/g, "").slice(-12),
    services,
    weekly,
    blockedDates: arr<unknown>(i.blockedDates).filter(isDateKey).slice(0, 120).sort(),
    slotStepMin: step === 15 || step === 60 ? step : 30,
    bufferMin: Math.round(clampInt(i.bufferMin, 0, 120, 0) / 15) * 15,
    minNoticeHours: clampInt(i.minNoticeHours, 0, 168, d.minNoticeHours),
    horizonDays: clampInt(i.horizonDays, 1, 90, d.horizonDays),
    rules,
    coupons,
  };
}

/** What blocks publishing. Empty = good to go. */
export function publishProblems(p: BProfile): string[] {
  const out: string[] = [];
  if (p.name.length < 2) out.push("Add your name.");
  if (!p.slug || p.slug.length < 3 || RESERVED_SLUGS.includes(p.slug)) out.push("Choose a link name (at least 3 letters/numbers).");
  if (!p.services.length) out.push("Add at least one service.");
  if (p.services.some((s) => s.name.length < 2)) out.push("Every service needs a name.");
  if (!p.weekly.some((w) => w.enabled)) out.push("Turn on at least one working day.");
  return out;
}

export function toPublic(p: BProfile): PublicProfile {
  const { coupons, ...rest } = p;
  return { ...rest, hasCoupons: coupons.some((c) => c.active) };
}

/* ---------------- client-details validation ---------------- */

export interface ClientInput { name: string; phone: string; email?: string; dob: string; tob?: string; pob: string; note?: string }

export function normalizePhone(raw: string): string | null {
  let d = (raw || "").replace(/\D/g, "");
  if (d.length === 12 && d.startsWith("91")) d = d.slice(2);
  if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  return /^[6-9]\d{9}$/.test(d) ? d : null;
}

/** Returns a cleaned client or an error message. */
export function validateClient(c: Partial<ClientInput>, nowMs: number): { ok: true; client: Appointment["client"] } | { ok: false; error: string } {
  const name = str(c.name, 80);
  if (name.length < 2) return { ok: false, error: "Please enter your name." };
  const phone = normalizePhone(c.phone ?? "");
  if (!phone) return { ok: false, error: "Enter a valid 10-digit mobile number." };
  const email = str(c.email, 120);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: "That email doesn't look right." };
  const dob = c.dob ?? "";
  if (!isDateKey(dob) || dob < "1900-01-01" || dob > dateKeyIST(nowMs)) return { ok: false, error: "Enter a valid date of birth." };
  const tob = (c.tob ?? "").trim();
  if (tob && !isHHMM(tob)) return { ok: false, error: "Enter birth time as HH:MM, or leave it blank if unknown." };
  const pob = str(c.pob, 80);
  if (pob.length < 2) return { ok: false, error: "Enter your birth place (city)." };
  return { ok: true, client: { name, phone, email, dob, tob, pob, note: str(c.note, 300) } };
}
