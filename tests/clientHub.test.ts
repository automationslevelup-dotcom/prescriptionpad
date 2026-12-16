import { test } from "node:test";
import assert from "node:assert/strict";
import { defaultProfile, generateSlots, sanitizeProfile, type Appointment } from "../lib/booking/core";
import { buildClients, upcomingBirthdays } from "../lib/clientHub";

test("holiday mode closes dates before the resume date, then reopens", () => {
  const p = sanitizeProfile({ ...defaultProfile(), holidayUntil: "2026-12-18" });
  const now = Date.parse("2026-12-13T00:00:00Z");
  assert.equal(generateSlots(p, { durationMin: 30 }, "2026-12-17", now, new Set()).length, 0);
  assert.ok(generateSlots(p, { durationMin: 30 }, "2026-12-18", now, new Set()).length > 0);
  assert.equal("holidayUntil" in sanitizeProfile(defaultProfile()), false);
});

test("one client per mobile across booking and payment; unpaid holds ignored", () => {
  const a = (over: object) => ({
    id: "1", serviceName: "Prashna", total: 500, status: "confirmed", start: "2026-12-10T05:00:00Z", createdAt: "2026-12-01T00:00:00Z",
    client: { name: "A", phone: "9810000001", dob: "1992-12-16", tob: "", pob: "Mathura" },
    payment: { provider: "cashfree", paidAt: "2026-12-01T00:00:00Z" }, ...over,
  }) as unknown as Appointment;
  const list = buildClients([a({}), a({ id: "2", status: "held", client: { name: "B", phone: "9820000002" }, payment: { provider: "cashfree" } })], [],
    [{ id: "m", date: "2026-12-11", client: "A", mobile: "9810000001", service: "Kundli Milan", amount: 1000, method: "Cash", createdAt: "" }], {}, false);
  assert.equal(list.length, 1);
  assert.deepEqual([list[0].sessions, list[0].spend, list[0].source], [2, 1500, "Online booking"]);
  assert.equal(upcomingBirthdays(list, "2026-12-13")[0].days, 3);
});
