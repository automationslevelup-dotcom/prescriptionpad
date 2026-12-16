import { verifyPayment } from "@/lib/booking/service";
import { clientIp, handle, rateLimit, readJson } from "@/lib/booking/http";

export const dynamic = "force-dynamic";

/** Browser calls this after the Cashfree checkout; the server re-verifies everything. */
export const POST = (req: Request) =>
  handle(async () => {
    rateLimit(`verify:${clientIp(req)}`, 20, 10 * 60_000);
    const b = await readJson<Record<string, string>>(req);
    return verifyPayment({
      id: String(b.id ?? ""),
      orderId: String(b.orderId ?? ""),
      paymentId: String(b.paymentId ?? ""), // demo mode only
      signature: String(b.signature ?? ""), // demo mode only
    });
  });
