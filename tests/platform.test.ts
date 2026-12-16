import test from "node:test";
import assert from "node:assert/strict";
import { validSlug } from "../lib/tenant";
import { hashPassword, checkPassword, payState, dueAmount, summarize, type TenantRec } from "../lib/platform/tenants";

const rec = (o: Partial<TenantRec> = {}): TenantRec => ({
  id: "x", name: "A", phone: "", plan: "monthly", amount: 749, payments: [], status: "invited", createdAt: new Date().toISOString(), note: "", ...o,
});

test("slug rules: reserved, format, double hyphen", () => {
  assert.equal(validSlug("pandit-sharma"), true);
  for (const bad of ["www", "owner", "ab", "-abc", "abc-", "a--b", "1abc", "Abc", "has space", "x".repeat(31)]) assert.equal(validSlug(bad), false, bad);
});

test("password hash verifies only the right password", () => {
  const h = hashPassword("secret-pass-1");
  assert.equal(checkPassword("secret-pass-1", h), true);
  assert.equal(checkPassword("secret-pass-2", h), false);
  assert.equal(checkPassword("x", undefined), false);
});

test("payment state: unpaid / partial / paid and due amount", () => {
  assert.equal(payState(rec()), "unpaid");
  const p = { id: "p", at: "", mode: "upi" as const, ref: "" };
  assert.equal(payState(rec({ payments: [{ ...p, amount: 300 }] })), "partial");
  assert.equal(dueAmount(rec({ payments: [{ ...p, amount: 300 }] })), 449);
  assert.equal(payState(rec({ payments: [{ ...p, amount: 749 }] })), "paid");
});

test("owner summary counts onboarded, collected and pending", () => {
  const p = { id: "p", at: "", mode: "upi" as const, ref: "" };
  const s = summarize([
    rec({ slug: "a", status: "active", payments: [{ ...p, amount: 749 }] }),
    rec({ amount: 4999, payments: [{ ...p, amount: 4999 }] }),
    rec({ payments: [{ ...p, amount: 100 }] }),
  ]);
  assert.equal(s.onboarded, 1); assert.equal(s.paidNotJoined, 1); assert.equal(s.waitingPayment, 1);
  assert.equal(s.collected, 5848); assert.equal(s.pending, 649);
});
