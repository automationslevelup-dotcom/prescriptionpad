import crypto from "crypto";
import { cookies } from "next/headers";
import { DEMO, DEMO_USER, DEMO_PASS } from "./demo";
import { currentTenant } from "./tenant";
import { getTenantBySlug, checkPassword, touchSeen } from "./platform/tenants";

/**
 * Minimal, dependency-free admin auth. A login checks the password against
 * ADMIN_PASSWORD and issues an HMAC-signed, HttpOnly session cookie. Protected
 * API routes verify the cookie server-side, so the admin and the write API
 * can't be used without logging in.
 */

export const COOKIE_NAME = "jyotish_rx_admin";
export const COOKIE_MAX_AGE = 60 * 60 * 12; // 12 hours

/** Env values pasted into Vercel/.env often carry stray spaces, newlines or wrapping quotes —
 *  that alone makes a correct password "fail". Normalise them once here. */
function clean(v: string | undefined): string {
  let t = (v ?? "").trim();
  if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) t = t.slice(1, -1).trim();
  return t;
}
function username(): string {
  return clean(process.env.ADMIN_USERNAME) || (DEMO ? DEMO_USER : "");
}
function password(): string {
  return clean(process.env.ADMIN_PASSWORD) || (DEMO ? DEMO_PASS : "");
}
function secret(): string {
  // ADMIN_SECRET is preferred. If it was forgotten, derive a signing key from the
  // password so login still works (changing the password then also logs everyone out).
  const s = clean(process.env.ADMIN_SECRET);
  if (s) return s;
  const pw = password() || ownerPassword();
  return pw ? crypto.createHash("sha256").update(`jyotish-rx-session|${pw}`).digest("hex") : "";
}
function ownerUser(): string { return clean(process.env.OWNER_USERNAME) || clean(process.env.ADMIN_USERNAME); }
function ownerPassword(): string { return clean(process.env.OWNER_PASSWORD) || clean(process.env.ADMIN_PASSWORD); }
export const OWNER_COOKIE = "vda_owner";

/** Single-astrologer (root domain) login is configured through ADMIN_USERNAME / ADMIN_PASSWORD. */
export function isAuthConfigured(): boolean {
  return Boolean(username() && password());
}
export function isOwnerConfigured(): boolean {
  return Boolean(ownerUser() && ownerPassword() && secret());
}

function safeEqual(input: string, expected: string): boolean {
  const a = Buffer.from(input);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function checkCredentials(user: string, pass: string): boolean {
  // evaluate both to keep timing roughly constant
  // username is compared case-insensitively and trimmed (phones auto-capitalise / add spaces)
  const okUser = safeEqual(String(user ?? "").trim().toLowerCase(), username().toLowerCase());
  const okPass = safeEqual(String(pass ?? "").trim(), password());
  return okUser && okPass;
}


const sign = (payload: string) => crypto.createHmac("sha256", secret()).update(payload).digest("hex");

/** Session token bound to ONE tenant ("_" = the root/single-astrologer site). */
export function createToken(tenant: string | null = null, kind: "rx" | "owner" = "rx"): string {
  if (!secret()) throw new Error("ADMIN_SECRET is not configured");
  const payload = `${kind}~${tenant ?? "_"}~${Date.now() + COOKIE_MAX_AGE * 1000}`;
  return `${payload}.${sign(payload)}`;
}

function parseToken(token: string | null | undefined, kind: "rx" | "owner"): { tenant: string | null } | null {
  if (!token || !secret()) return null;
  const dot = token.lastIndexOf(".");
  if (dot < 0) return null;
  const payload = token.slice(0, dot), sig = token.slice(dot + 1);
  const expected = sign(payload);
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  const [k, t, exp] = payload.split("~");
  if (k !== kind) return null;
  const e = Number(exp);
  if (!Number.isFinite(e) || e <= Date.now()) return null;
  return { tenant: t === "_" ? null : t };
}

/** True only if the token is valid AND was issued for the tenant this request is for
 *  AND that astrologer's account is active. (Async: it looks at the request's host.) */
export async function verifyToken(token?: string | null): Promise<boolean> {
  const p = parseToken(token, "rx");
  if (!p) return false;
  const here = await currentTenant();
  if (p.tenant !== here) return false; // a token from another astrologer's site is worthless here
  if (here) {
    const t = await getTenantBySlug(here);
    if (!t || t.status !== "active") return false;
  }
  return true;
}

export function verifyOwnerToken(token?: string | null): boolean {
  return parseToken(token, "owner") !== null;
}
export async function requireOwner(): Promise<boolean> {
  return verifyOwnerToken((await cookies()).get(OWNER_COOKIE)?.value);
}
export function checkOwnerCredentials(user: string, pass: string): boolean {
  if (!isOwnerConfigured()) return false;
  const okUser = safeEqual(String(user ?? "").trim().toLowerCase(), ownerUser().toLowerCase());
  const okPass = safeEqual(String(pass ?? "").trim(), ownerPassword());
  return okUser && okPass;
}

/* ---------- login throttling (per IP + site; best effort per server instance) ---------- */
const fails = new Map<string, { n: number; first: number }>();
const WINDOW = 10 * 60_000, MAX_FAILS = 8;
export function throttled(key: string): boolean {
  const f = fails.get(key);
  if (!f) return false;
  if (Date.now() - f.first > WINDOW) { fails.delete(key); return false; }
  return f.n >= MAX_FAILS;
}
export function noteFail(key: string) {
  const f = fails.get(key);
  if (!f || Date.now() - f.first > WINDOW) fails.set(key, { n: 1, first: Date.now() });
  else f.n++;
}
export function clearFails(key: string) { fails.delete(key); }

export type LoginResult = { ok: true; tenant: string | null } | { ok: false; status: number; error: string };

/** Login for the current request's site: an astrologer's own sub-domain, or the root site (env credentials). */
export async function authenticate(user: string, pass: string): Promise<LoginResult> {
  const tenant = await currentTenant();
  if (!tenant) {
    if (!isAuthConfigured()) return { ok: false, status: 503, error: "Admin login is not configured. Set ADMIN_USERNAME and ADMIN_PASSWORD (and ADMIN_SECRET) in Vercel Environment Variables, then redeploy." };
    return checkCredentials(user, pass) ? { ok: true, tenant: null } : { ok: false, status: 401, error: "Incorrect username or password" };
  }
  if (!secret()) return { ok: false, status: 503, error: "Server is not configured (ADMIN_SECRET / OWNER_PASSWORD missing)." };
  const u = String(user ?? "").trim().toLowerCase();
  const pw = String(pass ?? "").trim();
  let t = await getTenantBySlug(tenant);
  // run the hash even for unknown accounts so timing doesn't reveal which sites exist
  let pwOk = checkPassword(pw, t?.passHash ?? "00:00");
  if (!t || t.username !== u || !pwOk) {
    // a just-created account may be missing from this server's 4s cache → re-read once from the database
    t = await getTenantBySlug(tenant, true);
    pwOk = checkPassword(pw, t?.passHash ?? "00:00");
  }
  if (!t || t.username !== u || !pwOk) return { ok: false, status: 401, error: "Incorrect username or password" };
  if (t.status === "suspended") return { ok: false, status: 403, error: "Yeh account abhi band hai. Kripya support se sampark karein." };
  void touchSeen(tenant);
  return { ok: true, tenant };
}

/** One-time hand-off used right after sign-up (the join page lives on the root domain, the pad on the sub-domain). */
export function createHandoff(slug: string): string {
  const payload = `handoff~${slug}~${Date.now() + 2 * 60_000}`;
  return `${payload}.${sign(payload)}`;
}
export function readHandoff(token: string): string | null {
  const dot = token.lastIndexOf(".");
  if (dot < 0 || !secret()) return null;
  const payload = token.slice(0, dot), sig = token.slice(dot + 1);
  const expected = sign(payload);
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  const [k, slug, exp] = payload.split("~");
  return k === "handoff" && Number(exp) > Date.now() ? slug : null;
}
