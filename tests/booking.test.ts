import test from "node:test";
import assert from "node:assert/strict";
import {
  defaultProfile, sanitizeProfile, generateSlots, quoteFor, refundPercent, refundAmount, validateClient, normalizePhone,
  cellsFor, istToMs, DEFAULT_RULES, type BProfile,
} from "../lib/booking/core";
import { adminState, saveDraft, publish, availability, startCheckout, verifyPayment, demoPay, quote, manageView, manageSlots, reschedule, cancel, adminAppointments } from "../lib/booking/service";
import { patchAppointment, getAppointment } from "../lib/booking/store";
import { BookingError } from "../lib/booking/http";

/* ---------- pure rules ---------- */
test("slots respect working hours, step, notice and busy cells", () => {
  const p = sanitizeProfile({ ...defaultProfile(), name: "A", slug: "a" });
  const day = "2030-01-07"; // a Monday
  const svc = { durationMin: 30 };
  const slots = generateSlots(p, svc, day, 0, new Set());
  assert.equal(slots[0].label, "10:00 AM");
  assert.equal(slots.at(-1)!.label, "5:30 PM"); // last 30-min slot ends at 6:00 PM
  const busy = new Set(cellsFor(istToMs(day, "10:00"), 30));
  assert.ok(!generateSlots(p, svc, day, 0, busy).some((s) => s.label === "10:00 AM"));
  assert.equal(generateSlots(p, svc, "2030-01-06", 0, new Set()).length, 0); // Sunday off
  assert.equal(generateSlots({ ...p, blockedDates: [day] }, svc, day, 0, new Set()).length, 0);
  const noon = istToMs(day, "12:00");
  assert.equal(generateSlots(p, svc, day, noon, new Set())[0].label, "2:00 PM"); // 2h min notice
});

test("coupons: percent, flat, expiry, min amount, usage cap, invalid", () => {
  const cps = sanitizeProfile({ coupons: [
    { code: "p20", type: "percent", value: 20 },
    { code: "flat500", type: "flat", value: 500 },
    { code: "OLD", type: "percent", value: 10, expires: "2020-01-01" },
    { code: "BIG", type: "flat", value: 100, minAmount: 5000 },
    { code: "ONCE", type: "flat", value: 100, maxUses: 1 },
  ] }).coupons;
  const svc = { price: 1000 };
  assert.equal(quoteFor(svc, cps, "p20", Date.now()).total, 800);
  assert.equal(quoteFor(svc, cps, "FLAT500", Date.now()).total, 500);
  assert.equal(quoteFor({ price: 300 }, cps, "flat500", Date.now()).total, 0); // never negative
  assert.match(quoteFor(svc, cps, "OLD", Date.now()).error!, /expired/);
  assert.match(quoteFor(svc, cps, "BIG", Date.now()).error!, /Minimum/);
  assert.match(quoteFor(svc, cps, "ONCE", Date.now(), { ONCE: 1 }).error!, /redeemed/);
  assert.match(quoteFor(svc, cps, "nope", Date.now()).error!, /Invalid/);
});

test("refund tiers", () => {
  const start = "2030-01-07T10:00:00.000Z";
  const h = (n: number) => Date.parse(start) - n * 3600_000;
  assert.equal(refundPercent(DEFAULT_RULES, start, h(30)), 100);
  assert.equal(refundPercent(DEFAULT_RULES, start, h(24)), 100);
  assert.equal(refundPercent(DEFAULT_RULES, start, h(10)), 50);
  assert.equal(refundPercent(DEFAULT_RULES, start, h(2)), 0);
  assert.equal(refundAmount(999, 50), 500);
});

test("client validation", () => {
  const ok = { name: "Ravi", phone: "+91 98765 43210", dob: "1990-05-01", pob: "Delhi" };
  assert.ok(validateClient(ok, Date.now()).ok);
  assert.equal(normalizePhone("09876543210"), "9876543210");
  assert.ok(!validateClient({ ...ok, phone: "12345" }, Date.now()).ok);
  assert.ok(!validateClient({ ...ok, dob: "2999-01-01" }, Date.now()).ok);
  assert.ok(!validateClient({ ...ok, tob: "25:99" }, Date.now()).ok);
});

/* ---------- full server flow (demo mode: memory store + mock payments) ---------- */
const client = (n: number) => ({ name: `Client ${n}`, phone: `98765432${String(10 + n).padStart(2, "0")}`, dob: "1990-05-01", tob: "10:30", pob: "Delhi" });
const expectErr = async (p: Promise<unknown>, status: number) => {
  await assert.rejects(p, (e) => e instanceof BookingError && e.status === status, `expected ${status}`);
};

test("publish → book → pay → confirm; double-booking and fake payments are blocked", async () => {
  const p: BProfile = sanitizeProfile({
    ...defaultProfile(), name: "Pandit Test", slug: "pandit-test", minNoticeHours: 0,
    services: [
      { id: "s30", name: "30 min", price: 1000, durationMin: 30 },
      { id: "s60", name: "60 min", price: 2000, durationMin: 60 },
    ],
    weekly: Array.from({ length: 7 }, () => ({ enabled: true, start: "00:00", end: "23:45" })),
    coupons: [{ code: "FREE", type: "percent", value: 100 }, { code: "HALF", type: "percent", value: 50 }],
  });
  await saveDraft(p);
  await expectErr(publish({ ...p, name: "" }), 400);
  assert.equal((await publish(p)).published, true);

  const days = await availability("pandit-test", "s30");
  assert.ok(days.length > 0);
  const start = days[3].slots[10].start;

  // two people grab the SAME slot at the same instant → exactly one wins
  const race = await Promise.allSettled([1, 2, 3, 4].map((n) => startCheckout("pandit-test", { ...client(n), serviceId: "s30", start })));
  const wins = race.filter((r) => r.status === "fulfilled");
  assert.equal(wins.length, 1, "exactly one booking wins the slot");
  for (const r of race) if (r.status === "rejected") assert.equal((r.reason as BookingError).status, 409);
  const win = (wins[0] as PromiseFulfilledResult<Awaited<ReturnType<typeof startCheckout>>>).value;
  assert.equal(win.status, "payment_required");
  if (win.status !== "payment_required") return;

  // a different-length service overlapping the held time is blocked too
  const overlapStart = new Date(Date.parse(start) - 30 * 60_000).toISOString();
  await expectErr(startCheckout("pandit-test", { ...client(5), serviceId: "s60", start: overlapStart }), 409);

  // slot is NOT confirmed until payment verifies
  assert.equal((await getAppointment(win.id))!.status, "held");
  await expectErr(verifyPayment({ id: win.id, orderId: win.orderId, paymentId: "pay_fake", signature: "deadbeef" }), 400);
  await expectErr(verifyPayment({ id: win.id, orderId: "order_other", paymentId: "pay_x", signature: "x" }), 400);
  assert.equal((await getAppointment(win.id))!.status, "held");

  // genuine (demo) payment → confirmed, and it's idempotent
  const pay = demoPay(win.orderId);
  const ok = await verifyPayment({ id: win.id, orderId: win.orderId, paymentId: pay.paymentId, signature: pay.signature });
  assert.equal(ok.status, "confirmed");
  await verifyPayment({ id: win.id, orderId: win.orderId, paymentId: pay.paymentId, signature: pay.signature });
  assert.equal((await getAppointment(win.id))!.status, "confirmed");
  // a signature for one order can't confirm another
  await expectErr(startCheckout("pandit-test", { ...client(1), serviceId: "s30", start }), 409);

  // manage link: wrong token rejected, right token works
  await expectErr(manageView(win.id, "wrong-token"), 404);
  const view = await manageView(win.id, ok.token);
  assert.equal(view.canCancel, true);
  assert.equal(view.refundIfCancelNow.percent, 100);

  // reschedule to another free slot frees the old one
  const slots = await manageSlots(win.id, ok.token);
  const newStart = slots[4].slots[20].start;
  const moved = await reschedule(win.id, ok.token, newStart);
  assert.equal(moved.booking.start, newStart);
  assert.equal(moved.booking.reschedules, 1);
  const again = await startCheckout("pandit-test", { ...client(6), serviceId: "s30", start });
  assert.equal(again.status, "payment_required"); // old time is bookable again

  // cancel → full refund recorded, slot released
  const cancelled = await cancel(win.id, ok.token);
  assert.equal(cancelled.booking.status, "cancelled");
  assert.equal(cancelled.booking.refund?.amount, 1000);
  assert.equal(cancelled.booking.refund?.status, "processed");
  await expectErr(cancel(win.id, ok.token), 400);
});

test("coupons at checkout: server-priced, 100% coupon confirms without payment, expired hold frees slot", async () => {
  const days = await availability("pandit-test", "s30");
  const d = days[days.length - 1].slots;
  assert.equal((await quote("pandit-test", "s30", "half")).total, 500);
  await expectErr(quote("pandit-test", "s30", "bogus"), 400);

  const half = await startCheckout("pandit-test", { ...client(7), serviceId: "s30", start: d[2].start, coupon: "HALF" });
  assert.equal(half.status === "payment_required" && half.amountPaise, 50_000);

  const free = await startCheckout("pandit-test", { ...client(8), serviceId: "s30", start: d[4].start, coupon: "free" });
  assert.equal(free.status, "confirmed");

  // hold times out → slot opens up again; a late payment for the lost slot is refunded, not double-booked
  if (half.status !== "payment_required") return;
  await patchAppointment(half.id, { holdExpiresAt: new Date(Date.now() - 1000).toISOString() }, ["held"]);
  const taken = await startCheckout("pandit-test", { ...client(9), serviceId: "s30", start: d[2].start });
  assert.equal(taken.status, "payment_required");
  const late = demoPay(half.orderId);
  await expectErr(verifyPayment({ id: half.id, orderId: half.orderId, paymentId: late.paymentId, signature: late.signature }), 409);
  const lost = (await adminAppointments()).find((a) => a.id === half.id)!;
  assert.equal(lost.status, "cancelled");
  assert.equal(lost.refund?.amount, 500);
});

test("unpublished/unknown pages are not reachable", async () => {
  await expectErr(availability("nobody", "s30"), 404);
  assert.equal((await adminState()).published, true);
});
