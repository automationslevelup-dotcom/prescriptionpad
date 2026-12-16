import { adminAppointments, adminCancel } from "@/lib/booking/service";
import { BookingError, handle, readJson, requireAdmin } from "@/lib/booking/http";

export const dynamic = "force-dynamic";

export const GET = () => handle(async () => { await requireAdmin("booking"); return adminAppointments(); });

export const POST = (req: Request) => handle(async () => {
  await requireAdmin("booking");
  const b = await readJson<{ id?: string; action?: string }>(req);
  if (b.action === "cancel" && b.id) return adminCancel(b.id);
  throw new BookingError(400, "Unknown action.");
});
