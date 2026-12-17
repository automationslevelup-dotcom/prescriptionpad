import crypto from "crypto";
import { DEMO } from "../demo";

/**
 * Payments via Cashfree Payments (UPI, cards, netbanking, wallets). The browser is never
 * trusted: after checkout the server re-fetches the order from Cashfree's API and only
 * confirms a slot if the order is PAID for exactly the booked amount. A signed webhook
 * confirms bookings if the customer closes the tab after paying.
 *
 * Env: CASHFREE_APP_ID, CASHFREE_SECRET_KEY, CASHFREE_ENV (sandbox | production),
 *      SITE_URL (optional, https URL of this site; used as the per-order webhook URL).
 * Webhooks are signed with CASHFREE_SECRET_KEY, so no separate webhook secret is needed.
 * With no keys, DEMO_MODE shows a clearly-labelled fake checkout (no money).
 */

export type PayMode = "cashfree" | "mock" | "off";
export type CashfreeEnv = "sandbox" | "production";

const APP_ID = () => (process.env.CASHFREE_APP_ID || "").trim();
const SECRET = () => (process.env.CASHFREE_SECRET_KEY || "").trim();
const MOCK_SECRET = () => `mock|${(process.env.ADMIN_SECRET || "demo-secret").trim()}`;

export function payMode(): PayMode {
  if (APP_ID() && SECRET()) return "cashfree";
  return DEMO ? "mock" : "off";
}
export function cashfreeEnv(): CashfreeEnv {
  const v = (process.env.CASHFREE_ENV || "sandbox").trim().toLowerCase();
  return v === "production" || v === "prod" || v === "live" ? "production" : "sandbox";
}
const BASE = () => (cashfreeEnv() === "production" ? "https://api.cashfree.com/pg" : "https://sandbox.cashfree.com/pg");

const hmacHex = (secret: string, data: string) => crypto.createHmac("sha256", secret).update(data).digest("hex");
function safeEq(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function cf<T>(method: "GET" | "POST", url: string, body?: unknown): Promise<T> {
  const res = await fetch(`${BASE()}${url}`, {
    method,
    headers: {
      "x-client-id": APP_ID(),
      "x-client-secret": SECRET(),
      "x-api-version": "2023-08-01",
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  const json = (await res.json().catch(() => ({}))) as T & { message?: string };
  if (!res.ok) throw new Error(json.message || `Cashfree HTTP ${res.status}`);
  return json;
}

export interface Customer { name: string; phone: string; email?: string }

export async function createOrder(
  amountRupees: number,
  receipt: string,
  customer: Customer,
): Promise<{ orderId: string; paymentSessionId: string }> {
  if (payMode() === "mock") return { orderId: `order_mock_${crypto.randomBytes(8).toString("hex")}`, paymentSessionId: "" };
  const phone = String(customer.phone || "").replace(/\D/g, "").slice(-10);
  const site = (process.env.SITE_URL || "").trim().replace(/\/+$/, "");
  const orderId = `ord_${receipt}`.slice(0, 50);
  const o = await cf<{ order_id: string; payment_session_id: string }>("POST", "/orders", {
    order_id: orderId,
    order_amount: amountRupees,
    order_currency: "INR",
    customer_details: {
      customer_id: `cust_${phone || "guest"}`,
      customer_phone: phone,
      customer_name: customer.name || undefined,
      customer_email: customer.email || undefined,
    },
    order_meta: site.startsWith("https://") ? { notify_url: `${site}/api/book/webhook` } : undefined,
  });
  return { orderId: o.order_id, paymentSessionId: o.payment_session_id };
}

/** Demo only: issue the signature a real checkout would have returned. */
export function mockPay(orderId: string): { paymentId: string; signature: string } {
  if (payMode() !== "mock") throw new Error("Mock payments are disabled.");
  const paymentId = `pay_mock_${crypto.randomBytes(8).toString("hex")}`;
  return { paymentId, signature: hmacHex(MOCK_SECRET(), `${orderId}|${paymentId}`) };
}

/**
 * Confirm a payment and return its payment id.
 * Cashfree: ask Cashfree itself whether this order is PAID for this exact amount.
 * Mock (demo): check the demo signature.
 */
export async function confirmPayment(orderId: string, paymentId: string, signature: string, amountRupees: number): Promise<string> {
  const mode = payMode();
  if (mode === "mock") {
    if (!safeEq(hmacHex(MOCK_SECRET(), `${orderId}|${paymentId}`), String(signature || ""))) throw new Error("Bad signature.");
    return paymentId;
  }
  if (mode !== "cashfree") throw new Error("Payments are not configured.");

  // Cashfree can take a moment to flip the order to PAID right after checkout: retry briefly.
  let order = await cf<{ order_status: string; order_amount: number; order_currency: string }>("GET", `/orders/${encodeURIComponent(orderId)}`);
  for (let i = 0; i < 3 && order.order_status !== "PAID"; i++) {
    await sleep(1200);
    order = await cf("GET", `/orders/${encodeURIComponent(orderId)}`);
  }
  if (order.order_currency !== "INR" || Math.round(Number(order.order_amount) * 100) !== amountRupees * 100) throw new Error("Payment does not match this booking.");
  if (order.order_status !== "PAID") throw new Error("Payment is not completed.");

  const pays = await cf<{ cf_payment_id: string | number; payment_status: string }[]>("GET", `/orders/${encodeURIComponent(orderId)}/payments`);
  const ok = Array.isArray(pays) ? pays.find((p) => p.payment_status === "SUCCESS") : undefined;
  return String(ok?.cf_payment_id ?? orderId);
}

/** Refund against the order (Cashfree refunds are per order, not per payment). Returns the refund id. */
export async function refundPayment(orderId: string, _paymentId: string, amountRupees: number): Promise<string> {
  void _paymentId;
  if (payMode() !== "cashfree") return `rfnd_mock_${crypto.randomBytes(6).toString("hex")}`;
  const refundId = `rf_${crypto.randomBytes(8).toString("hex")}`;
  const r = await cf<{ refund_id: string }>("POST", `/orders/${encodeURIComponent(orderId)}/refunds`, {
    refund_amount: amountRupees,
    refund_id: refundId,
    refund_speed: "STANDARD",
  });
  return r.refund_id || refundId;
}

/** Cashfree webhook signature: base64(HMAC_SHA256(timestamp + rawBody, secret_key)). */
export function verifyWebhook(rawBody: string, signature: string | null, timestamp: string | null): boolean {
  const secret = SECRET();
  if (!secret || !signature || !timestamp) return false;
  const expected = crypto.createHmac("sha256", secret).update(timestamp + rawBody).digest("base64");
  return safeEq(expected, signature);
}
