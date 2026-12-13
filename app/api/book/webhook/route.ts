import { NextResponse } from "next/server";
import { verifyWebhook } from "@/lib/booking/payments";
import { confirmFromWebhook } from "@/lib/booking/service";

export const dynamic = "force-dynamic";

/**
 * Razorpay → Settings → Webhooks → URL: https://YOUR-SITE/api/book/webhook
 * Events: payment.captured, order.paid. Secret = RAZORPAY_WEBHOOK_SECRET.
 * Confirms the booking even if the customer closed the tab right after paying.
 */
export async function POST(req: Request) {
  const raw = await req.text();
  if (!verifyWebhook(raw, req.headers.get("x-razorpay-signature"))) return NextResponse.json({ error: "bad signature" }, { status: 400 });
  try {
    const ev = JSON.parse(raw) as { event?: string; payload?: { payment?: { entity?: { id: string; order_id: string; amount: number; status: string } } } };
    const p = ev.payload?.payment?.entity;
    if ((ev.event === "payment.captured" || ev.event === "order.paid") && p?.order_id && p.status === "captured") {
      await confirmFromWebhook(p.order_id, p.id, p.amount);
    }
  } catch (e) {
    console.error("[booking] webhook", e);
    return NextResponse.json({ error: "retry" }, { status: 500 }); // Razorpay retries
  }
  return NextResponse.json({ ok: true });
}
