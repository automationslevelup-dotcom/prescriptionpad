import { getPublicProfile } from "@/lib/booking/service";
import { BookingError, handle, requireBookingOpen } from "@/lib/booking/http";

export const dynamic = "force-dynamic";

export const GET = (_req: Request, ctx: { params: Promise<{ slug: string }> }) =>
  handle(async () => {
    await requireBookingOpen();
    const p = await getPublicProfile((await ctx.params).slug);
    if (!p) throw new BookingError(404, "This booking page isn't available.");
    return p;
  });
