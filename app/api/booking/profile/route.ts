import { adminState, publish, saveDraft, unpublish } from "@/lib/booking/service";
import { BookingError, handle, readJson, requireAdmin } from "@/lib/booking/http";

export const dynamic = "force-dynamic";

export const GET = () => handle(async () => { await requireAdmin("booking"); return adminState(); });

export const PUT = (req: Request) => handle(async () => {
  await requireAdmin("booking");
  return saveDraft(await readJson(req));
});

export const POST = (req: Request) => handle(async () => {
  await requireAdmin("booking");
  const body = await readJson<{ action?: string; profile?: unknown }>(req);
  if (body.action === "publish") return publish(body.profile);
  if (body.action === "unpublish") return unpublish();
  throw new BookingError(400, "Unknown action.");
});
