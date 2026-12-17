import { availability } from "@/lib/booking/service";
import { handle, requireBookingOpen } from "@/lib/booking/http";

export const dynamic = "force-dynamic";

export const GET = (req: Request, ctx: { params: Promise<{ slug: string }> }) =>
  handle(async () => {
    await requireBookingOpen();
    const { slug } = await ctx.params;
    return availability(slug, new URL(req.url).searchParams.get("serviceId") ?? "");
  });
