import path from "path";
import type { Collection, Document } from "mongodb";
import { fs } from "../demo";
import { getMongoClient, getDbName, hasMongo } from "../mongodb";
import type { Appointment, ApptStatus, BProfile } from "./core";

/**
 * Persistence for the booking page.
 *
 * NO DOUBLE BOOKING is enforced by the database, not by checking-then-writing:
 * every active (held/confirmed) appointment stores the 15-minute `cells` it
 * occupies, and MongoDB has a UNIQUE index on `cells` limited to active docs.
 * Two people racing for overlapping times → exactly one insert wins.
 * (File/demo mode has no database, so it serialises writes with a mutex.)
 */

export class SlotTakenError extends Error {
  constructor() { super("That time was just taken."); }
}

export interface ProfileDoc { draft: BProfile | null; published: BProfile | null; publishedAt?: string }

const DATA_DIR = path.join(process.cwd(), "data");
const PROFILE_FILE = path.join(DATA_DIR, "bookingProfile.json");
const APPT_FILE = path.join(DATA_DIR, "appointments.json");

/* ---------------- profile ---------------- */

async function profileColl(): Promise<Collection<Document>> {
  return (await getMongoClient()).db(getDbName()).collection("booking_profile");
}

export async function readProfileDoc(): Promise<ProfileDoc> {
  try {
    if (hasMongo()) {
      const d = await (await profileColl()).findOne({ _id: "profile" as never });
      return { draft: d?.draft ?? null, published: d?.published ?? null, publishedAt: d?.publishedAt };
    }
    return JSON.parse(await fs.readFile(PROFILE_FILE, "utf8"));
  } catch (e) {
    if (hasMongo() && !(e instanceof SyntaxError)) throw e; // a Mongo outage must not look like "no profile"
    return { draft: null, published: null };
  }
}

export async function writeProfileDoc(doc: ProfileDoc): Promise<void> {
  if (hasMongo()) {
    await (await profileColl()).updateOne({ _id: "profile" as never }, { $set: { ...doc } }, { upsert: true });
    return;
  }
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(PROFILE_FILE, JSON.stringify(doc), "utf8");
}

/* ---------------- appointments: Mongo ---------------- */

let indexReady: Promise<unknown> | null = null;
async function apptColl(): Promise<Collection<Document>> {
  const c = (await getMongoClient()).db(getDbName()).collection("appointments");
  if (!indexReady) {
    indexReady = Promise.all([
      c.createIndex({ cells: 1 }, { unique: true, partialFilterExpression: { active: true }, name: "uniq_active_cells" }),
      c.createIndex({ "payment.orderId": 1 }, { sparse: true }),
      c.createIndex({ start: 1 }),
    ]).catch((e) => { indexReady = null; throw e; });
  }
  await indexReady;
  return c;
}
const isDup = (e: unknown) => (e as { code?: number })?.code === 11000;
const fromDoc = (d: Document | null): Appointment | null => {
  if (!d) return null;
  const { _id, ...rest } = d;
  void _id;
  return rest as unknown as Appointment;
};

/* ---------------- appointments: file / demo ---------------- */

let chain: Promise<unknown> = Promise.resolve();
function locked<T>(fn: () => Promise<T>): Promise<T> {
  const run = chain.then(fn);
  chain = run.then(() => undefined, () => undefined);
  return run;
}
async function fileRead(): Promise<Appointment[]> {
  try {
    const v = JSON.parse(await fs.readFile(APPT_FILE, "utf8"));
    return Array.isArray(v) ? v : [];
  } catch { return []; }
}
async function fileWrite(all: Appointment[]): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(APPT_FILE, JSON.stringify(all), "utf8");
}
function clashes(all: Appointment[], cells: string[], exceptId?: string): boolean {
  const mine = new Set(cells);
  return all.some((a) => a.active && a.id !== exceptId && a.cells.some((c) => mine.has(c)));
}

/* ---------------- public store API ---------------- */

export async function insertActive(a: Appointment): Promise<void> {
  if (hasMongo()) {
    try {
      await (await apptColl()).insertOne({ _id: a.id as never, ...a });
    } catch (e) {
      if (isDup(e)) throw new SlotTakenError();
      throw e;
    }
    return;
  }
  await locked(async () => {
    const all = await fileRead();
    if (clashes(all, a.cells)) throw new SlotTakenError();
    await fileWrite([a, ...all]);
  });
}

export async function getAppointment(id: string): Promise<Appointment | null> {
  if (hasMongo()) return fromDoc(await (await apptColl()).findOne({ _id: id as never }));
  return (await fileRead()).find((a) => a.id === id) ?? null;
}

export async function findByOrder(orderId: string): Promise<Appointment | null> {
  if (hasMongo()) return fromDoc(await (await apptColl()).findOne({ "payment.orderId": orderId }));
  return (await fileRead()).find((a) => a.payment.orderId === orderId) ?? null;
}

export async function listAppointments(): Promise<Appointment[]> {
  const all = hasMongo()
    ? ((await (await apptColl()).find({}).sort({ start: -1 }).limit(500).toArray()).map(fromDoc) as Appointment[])
    : await fileRead();
  return all.sort((a, b) => (a.start < b.start ? 1 : -1));
}

/** Every booking ever made (client history must not be cut at 500). */
export async function listAllAppointments(): Promise<Appointment[]> {
  if (!hasMongo()) return fileRead();
  return (await (await apptColl()).find({}).toArray()).map(fromDoc) as Appointment[];
}

/** Every booking that received money — no row limit, so totals are never cut short. */
export async function listPaidAppointments(): Promise<Appointment[]> {
  if (!hasMongo()) return (await fileRead()).filter((a) => a.payment.paidAt);
  return (await (await apptColl()).find({ "payment.paidAt": { $exists: true } }).toArray()).map(fromDoc) as Appointment[];
}

/**
 * Atomic compare-and-set: applies `patch` only while the status is one of
 * `whenStatus`. Returns the new document, or null if the precondition failed
 * (someone else already changed it). Throws SlotTakenError if `patch` moves it
 * onto cells another active booking holds.
 */
export async function patchAppointment(id: string, patch: Partial<Appointment>, whenStatus: ApptStatus[]): Promise<Appointment | null> {
  if (hasMongo()) {
    try {
      const r = await (await apptColl()).findOneAndUpdate(
        { _id: id as never, status: { $in: whenStatus } },
        { $set: patch as Document },
        { returnDocument: "after" },
      );
      return fromDoc(r);
    } catch (e) {
      if (isDup(e)) throw new SlotTakenError();
      throw e;
    }
  }
  return locked(async () => {
    const all = await fileRead();
    const cur = all.find((a) => a.id === id);
    if (!cur || !whenStatus.includes(cur.status)) return null;
    const next = { ...cur, ...patch };
    if (next.active && clashes(all, next.cells, id)) throw new SlotTakenError();
    await fileWrite(all.map((a) => (a.id === id ? next : a)));
    return next;
  });
}

/** Free the slots of unpaid holds whose time ran out. */
export async function expireHolds(nowIso: string): Promise<void> {
  if (hasMongo()) {
    await (await apptColl()).updateMany(
      { status: "held", holdExpiresAt: { $lt: nowIso } },
      { $set: { status: "expired", active: false } },
    );
    return;
  }
  await locked(async () => {
    const all = await fileRead();
    let changed = false;
    const next = all.map((a) => {
      if (a.status === "held" && a.holdExpiresAt && a.holdExpiresAt < nowIso) { changed = true; return { ...a, status: "expired" as const, active: false }; }
      return a;
    });
    if (changed) await fileWrite(next);
  });
}

/** Cells currently occupied (optionally ignoring one appointment, for rescheduling). */
export async function busyCells(exceptId?: string): Promise<Set<string>> {
  const docs = hasMongo()
    ? ((await (await apptColl()).find({ active: true }).toArray()).map(fromDoc) as Appointment[])
    : (await fileRead()).filter((a) => a.active);
  const s = new Set<string>();
  for (const a of docs) if (a.id !== exceptId) for (const c of a.cells) s.add(c);
  return s;
}

/** How many times each coupon code is used by live (held/confirmed) bookings. */
export async function couponUsage(): Promise<Record<string, number>> {
  const docs = hasMongo()
    ? ((await (await apptColl()).find({ coupon: { $exists: true }, status: { $in: ["held", "confirmed", "cancelled"] } }).toArray()).map(fromDoc) as Appointment[])
    : await fileRead();
  const out: Record<string, number> = {};
  for (const a of docs) if (a.coupon && (a.status === "held" || a.status === "confirmed")) out[a.coupon] = (out[a.coupon] ?? 0) + 1;
  return out;
}

export async function activeHoldsForPhone(phone: string): Promise<number> {
  if (hasMongo()) return (await apptColl()).countDocuments({ status: "held", "client.phone": phone });
  return (await fileRead()).filter((a) => a.status === "held" && a.client.phone === phone).length;
}
