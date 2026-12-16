import { startCheckout, type CheckoutInput } from "@/lib/booking/service";
import { clientIp, handle, rateLimit, readJson, requireBookingOpen } from "@/lib/booking/http";

export const dynamic = "force-dynamic";

export const POST = (req: Request, ctx: { params: Promise<{ slug: string }> }) =>
  handle(async () => {
    await requireBookingOpen();
    rateLimit(`checkout:${clientIp(req)}`, 8, 10 * 60_000);
    const { slug } = await ctx.params;
    return startCheckout(slug, await readJson<CheckoutInput & Record<string, unknown>>(req));
  });
