import crypto from "crypto";
import {
  type Appointment, type BProfile, type ClientInput, type PublicProfile, type Slot,
  cellsFor, defaultProfile, generateSlots, isSlotAvailable, publishProblems, quoteFor, refundAmount, refundPercent,
  dateKeyIST, isDateKey, istToMs, normalizePhone, sanitizeProfile, toPublic, upcomingDates, validateClient,
} from "./core";
import {
  SlotTakenError, activeHoldsForPhone, busyCells, couponUsage, expireHolds, findByOrder, getAppointment,
  insertActive, listAppointments, patchAppointment, readProfileDoc, writeProfileDoc,
} from "./store";
import { cashfreeEnv, confirmPayment, createOrder, mockPay, payMode, refundPayment, type PayMode } from "./payments";
import { BookingError } from "./http";

const HOLD_MINUTES = 12;
const MIN = 60_000;
const rid = (p: string) => `${p}_${crypto.randomBytes(9).toString("base64url")}`;

/* ================= astrologer side ================= */

export async function adminState() {
  const doc = await readProfileDoc();
  const draft = doc.draft ?? defaultProfile();
  const dirty = !doc.published || JSON.stringify(sanitizeProfile(doc.published)) !== JSON.stringify(draft);
  return { draft, published: Boolean(doc.published), publishedSlug: doc.published?.slug ?? "", dirty, payMode: payMode() as PayMode };
}

export async function saveDraft(input: unknown) {
  const draft = sanitizeProfile(input);
  const doc = await readProfileDoc();
  await writeProfileDoc({ ...doc, draft });
  return adminState();
}

export async function publish(input?: unknown) {
  const doc = await readProfileDoc();
  const draft = input ? sanitizeProfile(input) : doc.draft ?? defaultProfile();
  const problems = publishProblems(draft);
  if (problems.length) throw new BookingError(400, problems[0], { problems });
  if (payMode() === "off" && draft.services.some((s) => s.price > 0)) {
    throw new BookingError(400, "Online payments aren't set up yet. Add CASHFREE_APP_ID and CASHFREE_SECRET_KEY in your server settings, then publish.", { problems: ["payments"] });
  }
  await writeProfileDoc({ draft, published: draft, publishedAt: new Date().toISOString() });
  return adminState();
}

export async function unpublish() {
  const doc = await readProfileDoc();
  await writeProfileDoc({ ...doc, published: null });
  return adminState();
}

export async function adminAppointments(): Promise<Omit<Appointment, "token">[]> {
  await expireHolds(new Date().toISOString());
  return (await listAppointments()).filter((a) => a.status !== "expired").map(({ token, ...a }) => { void token; return a; });
}

/* ================= public side ================= */

async function publishedBySlug(slug: string): Promise<BProfile> {
  const doc = await readProfileDoc();
  if (!doc.published || doc.published.slug !== String(slug).toLowerCase()) throw new BookingError(404, "This booking page isn't available.");
  return doc.published;
}

export async function getPublicProfile(slug: string): Promise<PublicProfile | null> {
  try { return toPublic(await publishedBySlug(slug)); } catch { return null; }
}

export async function availability(slug: string, serviceId: string): Promise<{ date: string; slots: Slot[] }[]> {
  const p = await publishedBySlug(slug);
  const svc = p.services.find((s) => s.id === serviceId);
  if (!svc) throw new BookingError(404, "Service not found.");
  const now = Date.now();
  await expireHolds(new Date(now).toISOString());
  const busy = await busyCells();
  return upcomingDates(now, p.horizonDays)
    .map((date) => ({ date, slots: generateSlots(p, svc, date, now, busy) }))
    .filter((d) => d.slots.length);
}

export async function quote(slug: string, serviceId: string, code: string) {
  const p = await publishedBySlug(slug);
  const svc = p.services.find((s) => s.id === serviceId);
  if (!svc) throw new BookingError(404, "Service not found.");
  const q = quoteFor(svc, p.coupons, code, Date.now(), await couponUsage());
  if (q.error) throw new BookingError(400, q.error);
  return { base: q.base, discount: q.discount, total: q.total, code: q.coupon?.code ?? "" };
}

export interface CheckoutInput extends ClientInput { serviceId: string; start: string; coupon?: string }

export async function startCheckout(slug: string, input: CheckoutInput) {
  const p = await publishedBySlug(slug);
  const svc = p.services.find((s) => s.id === input?.serviceId);
  if (!svc) throw new BookingError(404, "Service not found.");
  const now = Date.now();

  const v = validateClient(input, now);
  if (!v.ok) throw new BookingError(400, v.error);

  await expireHolds(new Date(now).toISOString());
  if ((await activeHoldsForPhone(v.client.phone)) >= 2) {
    throw new BookingError(429, "You already have unpaid bookings in progress. Please finish or wait a few minutes.");
  }
  const busy = await busyCells();
  if (!isSlotAvailable(p, svc, input.start, now, busy)) throw new BookingError(409, "That time is no longer available. Please pick another slot.", { code: "SLOT_TAKEN" });

  const q = quoteFor(svc, p.coupons, input.coupon ?? "", now, await couponUsage());
  if (q.error) throw new BookingError(400, q.error);

  const startMs = Date.parse(input.start);
  const appt: Appointment = {
    id: rid("bk"),
    token: crypto.randomBytes(18).toString("base64url"),
    serviceId: svc.id,
    serviceName: svc.name,
    durationMin: svc.durationMin,
    start: new Date(startMs).toISOString(),
    end: new Date(startMs + svc.durationMin * MIN).toISOString(),
    cells: cellsFor(startMs, svc.durationMin + p.bufferMin),
    active: true,
    status: "held",
    holdExpiresAt: new Date(now + HOLD_MINUTES * MIN).toISOString(),
    client: v.client,
    price: q.base,
    discount: q.discount,
    total: q.total,
    coupon: q.coupon?.code,
    payment: { provider: q.total === 0 ? "free" : payMode() === "mock" ? "mock" : "cashfree" },
    rules: p.rules,
    reschedules: 0,
    history: [],
    createdAt: new Date(now).toISOString(),
  };

  if (appt.total > 0 && payMode() === "off") throw new BookingError(503, "Online payment isn't available right now.");

  try {
    await insertActive(appt); // DB-level unique cells → atomic, no double booking
  } catch (e) {
    if (e instanceof SlotTakenError) throw new BookingError(409, "That time was just taken. Please pick another slot.", { code: "SLOT_TAKEN" });
    throw e;
  }

  // 100 % coupon → nothing to pay, confirm straight away (still server-side).
  if (appt.total === 0) {
    const done = await patchAppointment(appt.id, { status: "confirmed", holdExpiresAt: undefined, confirmedAt: new Date().toISOString() }, ["held"]);
    if (!done) throw new BookingError(409, "That time was just taken. Please pick another slot.", { code: "SLOT_TAKEN" });
    return { status: "confirmed" as const, id: done.id, token: done.token };
  }

  try {
    const { orderId, paymentSessionId } = await createOrder(appt.total, appt.id, { name: appt.client.name, phone: appt.client.phone, email: appt.client.email });
    await patchAppointment(appt.id, { payment: { ...appt.payment, orderId } }, ["held"]);
    return {
      status: "payment_required" as const,
      mode: payMode(),
      id: appt.id,
      orderId,
      amountPaise: appt.total * 100,
      paymentSessionId,
      cfEnv: cashfreeEnv(),
      holdExpiresAt: appt.holdExpiresAt,
      prefill: { name: appt.client.name, contact: appt.client.phone, email: appt.client.email },
    };
  } catch (e) {
    await patchAppointment(appt.id, { status: "expired", active: false }, ["held"]); // release the slot
    console.error("[booking] order creation failed", e);
    throw new BookingError(502, "Couldn't start the payment. Please try again.");
  }
}

export function demoPay(orderId: string) {
  return mockPay(orderId);
}

/** Money arrived (verified). Move held → confirmed; idempotent. */
async function finalizePaid(appt: Appointment, paymentId: string) {
  if (appt.status === "confirmed") return appt;
  const paid = { ...appt.payment, paymentId, paidAt: new Date().toISOString() };
  const confirm = { status: "confirmed" as const, active: true, holdExpiresAt: undefined, confirmedAt: new Date().toISOString(), payment: paid };

  let done: Appointment | null = null;
  try {
    // held → confirmed. "expired" → confirmed only if nobody grabbed the slot meanwhile.
    done = await patchAppointment(appt.id, confirm, ["held", "expired"]);
  } catch (e) {
    if (!(e instanceof SlotTakenError)) throw e;
    // Customer paid after their hold lapsed AND someone else took the slot → refund in full.
    let refundId: string | undefined;
    let status: "processed" | "pending" = "pending";
    try { refundId = await refundPayment(appt.payment.orderId ?? "", paymentId, appt.total); status = "processed"; } catch (err) { console.error("[booking] auto-refund failed", err); }
    await patchAppointment(appt.id, {
      status: "cancelled", active: false, cancelledAt: new Date().toISOString(), payment: paid,
      refund: { amount: appt.total, percent: 100, status, refundId, at: new Date().toISOString() },
    }, ["held", "expired"]);
    throw new BookingError(409, "Your payment arrived after the slot was released and it's now booked by someone else. Your money is being refunded in full.", { code: "SLOT_LOST" });
  }
  if (done) return done;
  const cur = await getAppointment(appt.id); // lost a race to the webhook/verify twin
  if (cur?.status === "confirmed") return cur;
  throw new BookingError(409, "This booking can no longer be confirmed.");
}

export async function verifyPayment(input: { id: string; orderId: string; paymentId: string; signature: string }) {
  const appt = await getAppointment(String(input.id));
  if (!appt || !appt.payment.orderId || appt.payment.orderId !== input.orderId) throw new BookingError(400, "Payment verification failed.");
  let paymentId: string;
  try {
    paymentId = await confirmPayment(input.orderId, input.paymentId, input.signature, appt.total);
  } catch (e) {
    console.error("[booking] confirmPayment", e);
    throw new BookingError(400, "We couldn't confirm your payment with the bank yet. If money was deducted, your booking will confirm automatically within a few minutes.");
  }
  const done = await finalizePaid(appt, paymentId);
  return { status: "confirmed" as const, id: done.id, token: done.token };
}

/** Cashfree webhook path (PAYMENT_SUCCESS_WEBHOOK). */
export async function confirmFromWebhook(orderId: string, paymentId: string, amountPaise: number) {
  const appt = await findByOrder(orderId);
  if (!appt || appt.total * 100 !== amountPaise) return;
  try { await finalizePaid(appt, paymentId); } catch (e) { if (!(e instanceof BookingError)) throw e; }
}

/* ================= client manage link ================= */

async function authed(id: string, token: string): Promise<Appointment> {
  const a = await getAppointment(String(id));
  const ok = a && token && a.token.length === token.length && crypto.timingSafeEqual(Buffer.from(a.token), Buffer.from(token));
  if (!a || !ok) throw new BookingError(404, "Booking not found. Please check your link.");
  return a;
}

function abilities(a: Appointment, now: number) {
  const startMs = Date.parse(a.start);
  const live = a.status === "confirmed" && startMs > now;
  const canReschedule = live && a.reschedules < a.rules.maxReschedules && startMs - now >= a.rules.rescheduleHours * 3600_000;
  const pct = refundPercent(a.rules, a.start, now);
  return { canReschedule, canCancel: live, refundIfCancelNow: { percent: pct, amount: refundAmount(a.total, pct) } };
}

export async function manageView(id: string, token: string) {
  const a = await authed(id, token);
  if (a.status === "held" || a.status === "expired") throw new BookingError(404, "This booking was never completed.");
  const doc = await readProfileDoc();
  const p = doc.published ?? doc.draft;
  const { token: _t, cells: _c, active: _a, ...safe } = a;
  void _t; void _c; void _a;
  return {
    booking: safe,
    astrologer: { name: p?.name ?? "", photo: p?.photo ?? "", whatsapp: p?.whatsapp ?? "", slug: doc.published?.slug ?? "" },
    ...abilities(a, Date.now()),
  };
}

export async function manageSlots(id: string, token: string) {
  const a = await authed(id, token);
  const doc = await readProfileDoc();
  const p = doc.published;
  if (!p) throw new BookingError(404, "Booking page is offline.");
  const svc = p.services.find((s) => s.id === a.serviceId) ?? { durationMin: a.durationMin };
  const now = Date.now();
  await expireHolds(new Date(now).toISOString());
  const busy = await busyCells(a.id); // own current time doesn't block moving nearby
  return upcomingDates(now, p.horizonDays)
    .map((date) => ({ date, slots: generateSlots(p, svc, date, now, busy) }))
    .filter((d) => d.slots.length);
}

export async function reschedule(id: string, token: string, newStart: string) {
  const a = await authed(id, token);
  const now = Date.now();
  if (!abilities(a, now).canReschedule) throw new BookingError(400, `This booking can't be rescheduled now (${a.rules.rescheduleHours}h before the session is the last chance, up to ${a.rules.maxReschedules} times).`);
  const doc = await readProfileDoc();
  const p = doc.published;
  if (!p) throw new BookingError(404, "Booking page is offline.");
  const svc = { durationMin: a.durationMin };
  await expireHolds(new Date(now).toISOString());
  if (!isSlotAvailable(p, svc, newStart, now, await busyCells(a.id))) throw new BookingError(409, "That time isn't available. Please pick another.", { code: "SLOT_TAKEN" });
  const ms = Date.parse(newStart);
  try {
    const done = await patchAppointment(a.id, {
      start: new Date(ms).toISOString(),
      end: new Date(ms + a.durationMin * MIN).toISOString(),
      cells: cellsFor(ms, a.durationMin + p.bufferMin),
      reschedules: a.reschedules + 1,
      history: [...a.history, { from: a.start, at: new Date(now).toISOString() }],
    }, ["confirmed"]);
    if (!done) throw new BookingError(409, "This booking changed. Please reload.");
  } catch (e) {
    if (e instanceof SlotTakenError) throw new BookingError(409, "That time was just taken. Please pick another.", { code: "SLOT_TAKEN" });
    throw e;
  }
  return manageView(id, token);
}

async function doCancel(a: Appointment, by: "client" | "astrologer", forcePercent?: number) {
  const now = Date.now();
  const percent = forcePercent ?? refundPercent(a.rules, a.start, now);
  const offline = a.payment.provider === "offline"; // money (if any) is returned by hand
  const amount = a.payment.provider === "free" || (offline && !a.payment.paidAt) ? 0 : refundAmount(a.total, percent);
  const at = new Date(now).toISOString();
  // Flip status first (compare-and-set) so two taps can never refund twice.
  const done = await patchAppointment(a.id, {
    status: "cancelled", active: false, cancelledAt: at, cancelledBy: by,
    refund: { amount, percent, status: amount > 0 ? (offline ? "processed" : "pending") : "none", at },
  }, ["confirmed"]);
  if (!done) throw new BookingError(409, "This booking is already cancelled.");
  if (amount > 0 && a.payment.paymentId) {
    try {
      const refundId = await refundPayment(a.payment.orderId ?? "", a.payment.paymentId, amount);
      await patchAppointment(a.id, { refund: { amount, percent, status: "processed", refundId, at } }, ["cancelled"]);
    } catch (e) {
      console.error("[booking] refund failed — left as pending for manual action", e);
    }
  }
}

export async function cancel(id: string, token: string) {
  const a = await authed(id, token);
  if (a.status !== "confirmed" || Date.parse(a.start) <= Date.now()) throw new BookingError(400, "This booking can't be cancelled.");
  await doCancel(a, "client");
  return manageView(id, token);
}

export async function adminCancel(id: string) {
  const a = await getAppointment(String(id));
  if (!a || a.status !== "confirmed") throw new BookingError(400, "Only confirmed bookings can be cancelled.");
  await doCancel(a, "astrologer", 100); // astrologer-initiated → always full refund
  return { ok: true };
}

/* ================= calendar (astrologer) ================= */

/** Hours / days off / holiday. Written to the LIVE page as well as the draft, so it applies at once. */
export async function updateSchedule(input: { weekly?: unknown; block?: string; unblock?: string; holidayUntil?: string }) {
  const doc = await readProfileDoc();
  const today = dateKeyIST(Date.now());
  if (input.block !== undefined && (!isDateKey(input.block) || input.block < today)) throw new BookingError(400, "Choose today or a later date.");
  if (input.holidayUntil && (!isDateKey(input.holidayUntil) || input.holidayUntil <= today)) throw new BookingError(400, "Choose a resume date after today.");
  if (input.weekly !== undefined) {
    const w = input.weekly as { enabled?: boolean; start?: string; end?: string }[];
    if (!Array.isArray(w) || w.length !== 7 || w.some((d) => d.enabled && !(String(d.start) < String(d.end)))) throw new BookingError(400, "Closing time must be after opening time.");
  }
  const apply = (p: BProfile): BProfile => {
    let blocked = p.blockedDates.filter((d) => d >= today && d !== input.unblock);
    if (input.block && !blocked.includes(input.block)) blocked = [...blocked, input.block];
    return sanitizeProfile({
      ...p,
      blockedDates: blocked,
      ...(input.weekly !== undefined ? { weekly: input.weekly } : {}),
      ...(input.holidayUntil !== undefined ? { holidayUntil: input.holidayUntil } : {}),
    });
  };
  await writeProfileDoc({ ...doc, draft: apply(doc.draft ?? defaultProfile()), published: doc.published ? apply(doc.published) : null });
  return { ok: true };
}

export interface OfflineInput { name: string; phone: string; serviceId: string; date: string; time: string; source: string; dob?: string; tob?: string; pob?: string }

/** Walk-in / phone / referral booking. Takes the same 15-minute cells, so the public page cannot double book it. */
export async function addOfflineBooking(input: OfflineInput) {
  const doc = await readProfileDoc();
  const p = doc.published ?? doc.draft ?? defaultProfile();
  const svc = p.services.find((s) => s.id === input.serviceId);
  if (!svc) throw new BookingError(400, "Choose a service.");
  const name = String(input.name ?? "").trim().slice(0, 80);
  const phone = normalizePhone(String(input.phone ?? ""));
  if (name.length < 2) throw new BookingError(400, "Enter the client's name.");
  if (!phone) throw new BookingError(400, "Enter a valid 10-digit mobile number.");
  const source = input.source === "phone" || input.source === "referral" ? input.source : "walkin";
  const now = Date.now();
  if (!isDateKey(input.date) || input.date < dateKeyIST(now)) throw new BookingError(400, "Choose today or a later date.");
  if (!/^([01]\d|2[0-3]):(00|15|30|45)$/.test(input.time)) throw new BookingError(400, "Choose a time in 15-minute steps (e.g. 10:15).");
  if (p.blockedDates.includes(input.date)) throw new BookingError(409, "That date is blocked. Unblock it first.");
  await expireHolds(new Date(now).toISOString());
  const startMs = istToMs(input.date, input.time);
  const at = new Date(now).toISOString();
  const appt: Appointment = {
    id: rid("bk"), token: crypto.randomBytes(18).toString("base64url"),
    serviceId: svc.id, serviceName: svc.name, durationMin: svc.durationMin,
    start: new Date(startMs).toISOString(), end: new Date(startMs + svc.durationMin * MIN).toISOString(),
    cells: cellsFor(startMs, svc.durationMin + p.bufferMin), active: true, status: "confirmed", source,
    client: { name, phone, email: "", dob: isDateKey(input.dob) ? input.dob : "", tob: String(input.tob ?? "").slice(0, 5), pob: String(input.pob ?? "").trim().slice(0, 80), note: "" },
    price: svc.price, discount: 0, total: svc.price,
    payment: { provider: "offline" }, rules: p.rules, reschedules: 0, history: [], createdAt: at, confirmedAt: at,
  };
  try { await insertActive(appt); } catch (e) {
    if (e instanceof SlotTakenError) throw new BookingError(409, "That time is already booked.");
    throw e;
  }
  return { ok: true, id: appt.id };
}

export async function confirmOfflinePayment(id: string, method: string) {
  const a = await getAppointment(String(id));
  if (!a || a.payment.provider !== "offline" || a.status !== "confirmed" || a.payment.paidAt) throw new BookingError(400, "This payment can't be confirmed.");
  if (!["UPI QR", "Cash", "Bank transfer"].includes(method)) throw new BookingError(400, "Choose how you were paid.");
  await patchAppointment(a.id, { payment: { ...a.payment, method, paidAt: new Date().toISOString() } }, ["confirmed"]);
  return { ok: true };
}
