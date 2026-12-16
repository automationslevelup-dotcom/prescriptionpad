import { quote } from "@/lib/booking/service";
import { clientIp, handle, rateLimit, readJson, requireBookingOpen } from "@/lib/booking/http";

export const dynamic = "force-dynamic";

export const POST = (req: Request, ctx: { params: Promise<{ slug: string }> }) =>
  handle(async () => {
    await requireBookingOpen();
    rateLimit(`quote:${clientIp(req)}`, 30, 10 * 60_000); // stops coupon-code guessing
    const { slug } = await ctx.params;
    const b = await readJson<{ serviceId?: string; coupon?: string }>(req);
    return quote(slug, String(b.serviceId ?? ""), String(b.coupon ?? ""));
  });
