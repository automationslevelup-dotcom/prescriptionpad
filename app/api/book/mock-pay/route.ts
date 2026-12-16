import { demoPay } from "@/lib/booking/service";
import { BookingError, handle, readJson } from "@/lib/booking/http";
import { payMode } from "@/lib/booking/payments";

export const dynamic = "force-dynamic";

/** DEMO MODE ONLY (no Razorpay keys): stands in for the bank so the flow can be shown without real money. */
export const POST = (req: Request) =>
  handle(async () => {
    if (payMode() !== "mock") throw new BookingError(404, "Not found.");
    const b = await readJson<{ orderId?: string }>(req);
    if (!b.orderId || !/^order_mock_[a-f0-9]+$/.test(b.orderId)) throw new BookingError(400, "Bad order.");
    return demoPay(b.orderId);
  });
