import { cancel, manageSlots, manageView, reschedule } from "@/lib/booking/service";
import { BookingError, clientIp, handle, rateLimit, readJson } from "@/lib/booking/http";

export const dynamic = "force-dynamic";

export const GET = (req: Request, ctx: { params: Promise<{ id: string }> }) =>
  handle(async () => {
    rateLimit(`manage:${clientIp(req)}`, 60, 10 * 60_000);
    const { id } = await ctx.params;
    const u = new URL(req.url);
    const t = u.searchParams.get("t") ?? "";
    return u.searchParams.get("slots") ? manageSlots(id, t) : manageView(id, t);
  });

export const POST = (req: Request, ctx: { params: Promise<{ id: string }> }) =>
  handle(async () => {
    rateLimit(`managepost:${clientIp(req)}`, 20, 10 * 60_000);
    const { id } = await ctx.params;
    const b = await readJson<{ t?: string; action?: string; start?: string }>(req);
    const t = String(b.t ?? "");
    if (b.action === "cancel") return cancel(id, t);
    if (b.action === "reschedule") return reschedule(id, t, String(b.start ?? ""));
    throw new BookingError(400, "Unknown action.");
  });
