import { test } from "node:test";
import assert from "node:assert/strict";
import type { Appointment } from "../lib/booking/core";
import { byService, csv, financialYear, monthly, sum, toTxns } from "../lib/earnings";

const appt = (over: object) => ({
  id: "a", serviceName: "Prashna", total: 1000, client: { name: "A", phone: "9810000001" },
  payment: { provider: "cashfree", paidAt: "2026-11-30T20:00:00Z" }, ...over,
}) as unknown as Appointment;

test("counts only received money, net of refunds, dated in IST", () => {
  const t = toTxns([
    appt({}),
    appt({ id: "b", refund: { amount: 400, status: "pending" } }),
    appt({ id: "held", payment: { provider: "cashfree" } }),
    appt({ id: "fake", payment: { provider: "mock", paidAt: "2026-12-01T00:00:00Z" } }),
  ], [], false);
  assert.equal(t.length, 2);
  assert.equal(t[0].date, "2026-12-01");
  assert.equal(sum(t), 1600);
  assert.equal(monthly(t, "2026-12-13").at(-1)!.total, 1600);
  assert.equal(byService(t)[0].percent, 100);
});

test("financial year and CSV safety", () => {
  assert.equal(financialYear("2027-03-31").label, "2026-27");
  assert.equal(financialYear("2027-04-01").from, "2027-04-01");
  assert.equal(csv([["=1+1", 5]]), `"'=1+1","5"`);
});
