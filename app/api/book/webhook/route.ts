import { NextResponse } from "next/server";
import { verifyWebhook } from "@/lib/booking/payments";
import { confirmFromWebhook } from "@/lib/booking/service";

export const dynamic = "force-dynamic";

/**
 * Cashfree Dashboard → Developers → Webhooks → Add endpoint: https://YOUR-SITE/api/book/webhook
 * Event: Payment Success. Signed with your CASHFREE_SECRET_KEY (no separate webhook secret).
 * Confirms the booking even if the customer closed the tab right after paying.
 */
export async function POST(req: Request) {
  const raw = await req.text();
  if (!verifyWebhook(raw, req.headers.get("x-webhook-signature"), req.headers.get("x-webhook-timestamp"))) {
    return NextResponse.json({ error: "bad signature" }, { status: 400 });
  }
  try {
    const ev = JSON.parse(raw) as {
      type?: string;
      data?: {
        order?: { order_id?: string; order_amount?: number };
        payment?: { cf_payment_id?: string | number; payment_status?: string; payment_amount?: number };
      };
    };
    const order = ev.data?.order;
    const pay = ev.data?.payment;
    if (ev.type === "PAYMENT_SUCCESS_WEBHOOK" && order?.order_id && pay?.payment_status === "SUCCESS") {
      const amount = Number(pay.payment_amount ?? order.order_amount);
      await confirmFromWebhook(order.order_id, String(pay.cf_payment_id ?? order.order_id), Math.round(amount * 100));
    }
  } catch (e) {
    console.error("[booking] webhook", e);
    return NextResponse.json({ error: "retry" }, { status: 500 }); // Cashfree retries
  }
  return NextResponse.json({ ok: true });
}
