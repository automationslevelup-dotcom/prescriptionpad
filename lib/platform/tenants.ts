import crypto from "crypto";
import { kvGet, kvUpdate } from "../kv";
import { validSlug } from "../tenant";
import { cleanFeatures, type FeatureKey } from "../features";

/**
 * Owner-side records: one per astrologer you sell to. Stored in the shared
 * ("platform") store, never inside an astrologer's own data.
 *
 * Lifecycle:  invited (link created, account not made yet)  →  active (astrologer signed up)
 *             →  suspended (you switched them off). Payments are tracked separately.
 */
export type Plan = "monthly" | "yearly" | "custom";
export type TenantStatus = "invited" | "active" | "suspended";

export interface Payment {
  id: string;
  amount: number;
  at: string;          // ISO
  mode: "upi" | "cash" | "bank" | "other";
  ref: string;         // UTR / note
}

export interface TenantRec {
  id: string;          // secret token used in the join link
  name: string;        // astrologer's name as you know them
  phone: string;
  plan: Plan;
  amount: number;      // agreed price for the current period (₹)
  payments: Payment[]; // all money received
  status: TenantStatus;
  createdAt: string;
  note: string;
  // filled when the astrologer creates their account
  slug?: string;
  username?: string;
  passHash?: string;
  onboardedAt?: string;
  // subscription
  expiresAt?: string;
  lastSeenAt?: string;
  /** unlocked features; undefined = everything */
  features?: FeatureKey[];
}

const KEY = "tenants";
type Store = { items: TenantRec[] };

const PERIOD_DAYS: Record<Plan, number> = { monthly: 30, yearly: 365, custom: 30 };

export const paidTotal = (t: TenantRec) => t.payments.reduce((a, p) => a + p.amount, 0);
export const dueAmount = (t: TenantRec) => Math.max(0, t.amount - paidTotal(t));
export const isPaid = (t: TenantRec) => t.amount > 0 ? dueAmount(t) === 0 : paidTotal(t) > 0;
export function payState(t: TenantRec): "unpaid" | "partial" | "paid" {
  if (isPaid(t)) return "paid";
  return paidTotal(t) > 0 ? "partial" : "unpaid";
}

/* ---------- passwords (scrypt) ---------- */
export function hashPassword(pw: string): string {
  const salt = crypto.randomBytes(16);
  const h = crypto.scryptSync(pw, salt, 32);
  return `${salt.toString("hex")}:${h.toString("hex")}`;
}
export function checkPassword(pw: string, stored: string | undefined): boolean {
  if (!stored) return false;
  const [s, h] = stored.split(":");
  if (!s || !h) return false;
  const calc = crypto.scryptSync(pw, Buffer.from(s, "hex"), 32);
  const want = Buffer.from(h, "hex");
  return calc.length === want.length && crypto.timingSafeEqual(calc, want);
}

/* ---------- reads (small in-memory cache: these run on every request) ---------- */
let cache: { at: number; items: TenantRec[] } | null = null;
const TTL = 4_000;
async function all(fresh = false): Promise<TenantRec[]> {
  if (!fresh && cache && Date.now() - cache.at < TTL) return cache.items;
  const s = await kvGet<Store>(KEY, "platform");
  const items = s?.items ?? [];
  cache = { at: Date.now(), items };
  return items;
}
export const listTenants = (fresh = true) => all(fresh);
export async function getTenantById(id: string): Promise<TenantRec | null> {
  return (await all(true)).find((t) => t.id === id) ?? null;
}
export async function getTenantBySlug(slug: string, fresh = false): Promise<TenantRec | null> {
  return (await all(fresh)).find((t) => t.slug === slug) ?? null;
}
export async function slugTaken(slug: string): Promise<boolean> {
  return (await all(true)).some((t) => t.slug === slug);
}

/* ---------- writes ---------- */
async function mutate(fn: (items: TenantRec[]) => void | Promise<void>): Promise<TenantRec[]> {
  const s = await kvUpdate<Store>(KEY, "platform", async (cur) => {
    const items = cur?.items ? cur.items.map((x) => ({ ...x, payments: [...x.payments] })) : [];
    await fn(items);
    return { items };
  });
  cache = null;
  return s.items;
}
const rid = (n = 12) => crypto.randomBytes(n).toString("hex");

export async function createInvite(i: { name: string; phone: string; plan: Plan; amount: number; note?: string; paid?: number; ref?: string; features?: FeatureKey[] }): Promise<TenantRec> {
  const t: TenantRec = {
    id: rid(16), name: i.name.trim(), phone: i.phone.trim(), plan: i.plan, amount: Math.max(0, Math.round(i.amount)),
    payments: [], status: "invited", createdAt: new Date().toISOString(), note: (i.note || "").trim(),
    ...(i.features ? { features: cleanFeatures(i.features) } : {}),
  };
  if (i.paid && i.paid > 0) t.payments.push({ id: rid(6), amount: Math.round(i.paid), at: t.createdAt, mode: "upi", ref: i.ref || "" });
  if (isPaid(t)) t.expiresAt = new Date(Date.parse(t.createdAt) + PERIOD_DAYS[t.plan] * 86400000).toISOString();
  await mutate((items) => { items.unshift(t); });
  return t;
}

export async function addPayment(id: string, p: { amount: number; mode: Payment["mode"]; ref?: string; renew?: boolean }): Promise<TenantRec | null> {
  let out: TenantRec | null = null;
  await mutate((items) => {
    const t = items.find((x) => x.id === id);
    if (!t) return;
    const now = new Date();
    if (p.renew) {
      // a renewal: a new period at the same price, paid now
      const base = t.expiresAt && Date.parse(t.expiresAt) > now.getTime() ? new Date(t.expiresAt) : now;
      t.expiresAt = new Date(base.getTime() + PERIOD_DAYS[t.plan] * 86400000).toISOString();
      t.amount = paidTotal(t) + Math.max(0, Math.round(p.amount)); // keeps due = 0 after this payment
    }
    t.payments.push({ id: rid(6), amount: Math.round(p.amount), at: now.toISOString(), mode: p.mode, ref: (p.ref || "").trim() });
    // first full payment starts the subscription clock
    if (!t.expiresAt && isPaid(t)) t.expiresAt = new Date(now.getTime() + PERIOD_DAYS[t.plan] * 86400000).toISOString();
    out = t;
  });
  return out;
}

export async function updateTenant(id: string, patch: Partial<Pick<TenantRec, "name" | "phone" | "plan" | "amount" | "note" | "expiresAt">>): Promise<TenantRec | null> {
  let out: TenantRec | null = null;
  await mutate((items) => {
    const t = items.find((x) => x.id === id);
    if (!t) return;
    if (patch.name != null) t.name = String(patch.name).trim();
    if (patch.phone != null) t.phone = String(patch.phone).trim();
    if (patch.plan) t.plan = patch.plan;
    if (patch.amount != null) t.amount = Math.max(0, Math.round(Number(patch.amount) || 0));
    if (patch.note != null) t.note = String(patch.note).trim();
    if (patch.expiresAt !== undefined) t.expiresAt = patch.expiresAt || undefined;
    out = t;
  });
  return out;
}

export async function setFeatures(id: string, features: unknown): Promise<TenantRec | null> {
  let out: TenantRec | null = null;
  await mutate((items) => {
    const t = items.find((x) => x.id === id);
    if (!t) return;
    t.features = cleanFeatures(features);
    out = t;
  });
  return out;
}

export async function setStatus(id: string, status: "active" | "suspended"): Promise<TenantRec | null> {
  let out: TenantRec | null = null;
  await mutate((items) => {
    const t = items.find((x) => x.id === id);
    if (!t || !t.slug) return; // can only (de)activate a created account
    t.status = status;
    out = t;
  });
  return out;
}

export async function resetPassword(id: string, pw: string): Promise<TenantRec | null> {
  let out: TenantRec | null = null;
  await mutate((items) => {
    const t = items.find((x) => x.id === id);
    if (!t || !t.slug) return;
    t.passHash = hashPassword(pw);
    out = t;
  });
  return out;
}

/** Removes the owner-side record (and frees the link name). The caller wipes the data first. */
export async function removeTenantRecord(id: string): Promise<TenantRec | null> {
  let gone: TenantRec | null = null;
  await mutate((items) => {
    const i = items.findIndex((x) => x.id === id);
    if (i >= 0) gone = items.splice(i, 1)[0];
  });
  return gone;
}

export async function deleteInvite(id: string): Promise<boolean> {
  let ok = false;
  await mutate((items) => {
    const i = items.findIndex((x) => x.id === id);
    // never delete an account that already exists (it has data) — suspend it instead
    if (i >= 0 && !items[i].slug) { items.splice(i, 1); ok = true; }
  });
  return ok;
}

export class JoinError extends Error {}

/** The astrologer creates their account from the join link. Atomic: re-checks everything inside the write. */
export async function completeJoin(id: string, i: { slug: string; username: string; password: string }): Promise<TenantRec> {
  const slug = i.slug.trim().toLowerCase();
  const username = i.username.trim().toLowerCase();
  if (!validSlug(slug)) throw new JoinError("Link name 3–30 letters/numbers/hyphen, letter se shuru, aur reserved nahi.");
  if (!/^[a-z0-9._-]{3,32}$/.test(username)) throw new JoinError("Username 3–32 characters: letters, numbers, . _ -");
  if (i.password.length < 8) throw new JoinError("Password kam se kam 8 characters ka rakhein.");
  let out: TenantRec | null = null;
  await mutate((items) => {
    const t = items.find((x) => x.id === id);
    if (!t) throw new JoinError("Yeh link sahi nahi hai.");
    if (t.slug) throw new JoinError("Is link se account pehle hi ban chuka hai. Login karein.");
    if (!isPaid(t)) throw new JoinError("Payment abhi confirm nahi hui hai.");
    if (items.some((x) => x.slug === slug)) throw new JoinError("Yeh link name pehle se kisi ne le liya hai. Doosra chunein.");
    t.slug = slug; t.username = username; t.passHash = hashPassword(String(i.password ?? "").trim());
    t.status = "active"; t.onboardedAt = new Date().toISOString();
    if (!t.expiresAt) t.expiresAt = new Date(Date.now() + PERIOD_DAYS[t.plan] * 86400000).toISOString();
    out = t;
  });
  return out!;
}

export async function touchSeen(slug: string): Promise<void> {
  try {
    await mutate((items) => { const t = items.find((x) => x.slug === slug); if (t) t.lastSeenAt = new Date().toISOString(); });
  } catch { /* best effort */ }
}

/* ---------- owner dashboard numbers ---------- */
export function summarize(items: TenantRec[], now = Date.now()) {
  const active = items.filter((t) => t.status === "active");
  const collected = items.reduce((a, t) => a + paidTotal(t), 0);
  const pending = items.reduce((a, t) => a + dueAmount(t), 0);
  const soon = now + 7 * 86400000;
  return {
    total: items.length,
    onboarded: items.filter((t) => t.slug).length,
    active: active.length,
    suspended: items.filter((t) => t.status === "suspended").length,
    waitingPayment: items.filter((t) => !t.slug && !isPaid(t)).length,
    paidNotJoined: items.filter((t) => !t.slug && isPaid(t)).length,
    collected, pending,
    expiringSoon: items.filter((t) => t.slug && t.expiresAt && Date.parse(t.expiresAt) <= soon && Date.parse(t.expiresAt) > now).length,
    expired: items.filter((t) => t.slug && t.expiresAt && Date.parse(t.expiresAt) <= now).length,
  };
}
