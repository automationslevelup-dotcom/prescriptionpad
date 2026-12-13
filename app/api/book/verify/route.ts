import { verifyPayment } from "@/lib/booking/service";
import { clientIp, handle, rateLimit, readJson } from "@/lib/booking/http";

export const dynamic = "force-dynamic";

/** Browser calls this after the Razorpay checkout; the server re-verifies everything. */
export const POST = (req: Request) =>
  handle(async () => {
    rateLimit(`verify:${clientIp(req)}`, 20, 10 * 60_000);
    const b = await readJson<Record<string, string>>(req);
    return verifyPayment({
      id: String(b.id ?? ""),
      orderId: String(b.razorpay_order_id ?? ""),
      paymentId: String(b.razorpay_payment_id ?? ""),
      signature: String(b.razorpay_signature ?? ""),
    });
  });
