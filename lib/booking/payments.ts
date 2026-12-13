import crypto from "crypto";
import { DEMO } from "../demo";

/**
 * Payments. Razorpay is the real provider (UPI + cards). The browser is never
 * trusted: every payment is verified here with Razorpay's HMAC signature AND
 * re-fetched from Razorpay's API (amount, order, status) before a slot is
 * confirmed. A webhook confirms bookings if the customer closes the tab after
 * paying.
 *
 * Env: RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET.
 * With no keys, DEMO_MODE shows a clearly-labelled fake checkout (no money).
 */

export type PayMode = "razorpay" | "mock" | "off";

const KEY_ID = () => (process.env.RAZORPAY_KEY_ID || "").trim();
const KEY_SECRET = () => (process.env.RAZORPAY_KEY_SECRET || "").trim();
const MOCK_SECRET = () => `mock|${(process.env.ADMIN_SECRET || "demo-secret").trim()}`;

export function payMode(): PayMode {
  if (KEY_ID() && KEY_SECRET()) return "razorpay";
  return DEMO ? "mock" : "off";
}
export const publicKeyId = () => KEY_ID();

const hmac = (secret: string, data: string) => crypto.createHmac("sha256", secret).update(data).digest("hex");
function safeEq(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

async function rzp<T>(method: "GET" | "POST", url: string, body?: unknown): Promise<T> {
  const res = await fetch(`https://api.razorpay.com/v1${url}`, {
    method,
    headers: {
      Authorization: "Basic " + Buffer.from(`${KEY_ID()}:${KEY_SECRET()}`).toString("base64"),
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  const json = (await res.json().catch(() => ({}))) as T & { error?: { description?: string } };
  if (!res.ok) throw new Error(json.error?.description || `Razorpay HTTP ${res.status}`);
  return json;
}

export async function createOrder(amountRupees: number, receipt: string): Promise<{ orderId: string }> {
  if (payMode() === "mock") return { orderId: `order_mock_${crypto.randomBytes(8).toString("hex")}` };
  const o = await rzp<{ id: string }>("POST", "/orders", { amount: amountRupees * 100, currency: "INR", receipt: receipt.slice(0, 40) });
  return { orderId: o.id };
}

/** Signature the checkout returns: HMAC_SHA256(order_id|payment_id, key_secret). */
export function verifySignature(orderId: string, paymentId: string, signature: string): boolean {
  const secret = payMode() === "razorpay" ? KEY_SECRET() : MOCK_SECRET();
  return safeEq(hmac(secret, `${orderId}|${paymentId}`), String(signature || ""));
}

/** Demo only: issue the signature a real checkout would have returned. */
export function mockPay(orderId: string): { paymentId: string; signature: string } {
  if (payMode() !== "mock") throw new Error("Mock payments are disabled.");
  const paymentId = `pay_mock_${crypto.randomBytes(8).toString("hex")}`;
  return { paymentId, signature: hmac(MOCK_SECRET(), `${orderId}|${paymentId}`) };
}

/** Ask Razorpay itself whether this payment really paid this order, for this amount. */
export async function assertPaid(paymentId: string, orderId: string, amountRupees: number): Promise<void> {
  if (payMode() !== "razorpay") return;
  let p = await rzp<{ order_id: string; amount: number; currency: string; status: string }>("GET", `/payments/${encodeURIComponent(paymentId)}`);
  if (p.order_id !== orderId || p.amount !== amountRupees * 100 || p.currency !== "INR") throw new Error("Payment does not match this booking.");
  if (p.status === "authorized") p = await rzp("POST", `/payments/${encodeURIComponent(paymentId)}/capture`, { amount: amountRupees * 100, currency: "INR" });
  if (p.status !== "captured") throw new Error("Payment is not completed.");
}

export async function refundPayment(paymentId: string, amountRupees: number): Promise<string> {
  if (payMode() !== "razorpay") return `rfnd_mock_${crypto.randomBytes(6).toString("hex")}`;
  const r = await rzp<{ id: string }>("POST", `/payments/${encodeURIComponent(paymentId)}/refund`, { amount: amountRupees * 100 });
  return r.id;
}

export function verifyWebhook(rawBody: string, signature: string | null): boolean {
  const secret = (process.env.RAZORPAY_WEBHOOK_SECRET || "").trim();
  if (!secret || !signature) return false;
  return safeEq(hmac(secret, rawBody), signature);
}
