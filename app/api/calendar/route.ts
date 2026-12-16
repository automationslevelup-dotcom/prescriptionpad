import { BookingError, handle, readJson, requireAdmin } from "@/lib/booking/http";
import { addOfflineBooking, adminCancel, confirmOfflinePayment, updateSchedule, type OfflineInput } from "@/lib/booking/service";
import { expireHolds, listAllAppointments, readProfileDoc } from "@/lib/booking/store";
import { addDays, dateKeyIST, defaultProfile, fmtTime, generateSlots, isDateKey, sanitizeProfile, weekdayIST } from "@/lib/booking/core";

export const dynamic = "force-dynamic";

export const GET = (req: Request) => handle(async () => {
  await requireAdmin("calendar");
  const now = Date.now();
  await expireHolds(new Date(now).toISOString());
  const today = dateKeyIST(now);
  const asked = new URL(req.url).searchParams.get("from");
  const base = isDateKey(asked) ? asked : today;
  const from = addDays(base, -((weekdayIST(base) + 6) % 7)); // Monday

  const [doc, appts] = await Promise.all([readProfileDoc(), listAllAppointments()]);
  const p = sanitizeProfile(doc.published ?? doc.draft ?? defaultProfile()); // exactly what clients see
  const live = appts.filter((a) => a.active);
  const busy = new Set(live.flatMap((a) => a.cells));
  const shortest = Math.min(...p.services.map((s) => s.durationMin), 240);
  const view = (a: (typeof live)[number]) => ({
    id: a.id, date: dateKeyIST(Date.parse(a.start)), time: fmtTime(Date.parse(a.start)), start: a.start,
    name: a.client.name, phone: a.client.phone, service: a.serviceName, total: a.total,
    source: a.source ?? "online", held: a.status === "held",
    paid: Boolean(a.payment.paidAt) || a.total === 0,
    offline: a.payment.provider === "offline",
  });

  const days = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(from, i);
    const state = p.blockedDates.includes(date) ? "blocked" : p.holidayUntil && date < p.holidayUntil && date >= today ? "holiday" : p.weekly[weekdayIST(date)].enabled ? "open" : "off";
    const booked = live.filter((a) => dateKeyIST(Date.parse(a.start)) === date).map(view);
    const open = date < today ? [] : generateSlots({ ...p, minNoticeHours: 0 }, { durationMin: shortest }, date, now, busy);
    return { date, state, booked, open };
  });

  const toConfirm = live.filter((a) => a.status === "confirmed" && a.payment.provider === "offline" && !a.payment.paidAt && a.total > 0).map(view).sort((a, b) => (a.start < b.start ? -1 : 1));
  return {
    today, from, days, toConfirm,
    weekly: p.weekly, blockedDates: p.blockedDates.filter((d) => d >= today),
    holidayUntil: p.holidayUntil && p.holidayUntil > today ? p.holidayUntil : "",
    services: p.services.map((s) => ({ id: s.id, name: s.name, price: s.price, durationMin: s.durationMin })),
    published: Boolean(doc.published),
  };
});

export const POST = (req: Request) => handle(async () => {
  await requireAdmin("calendar");
  const b = await readJson<{ action?: string; id?: string; method?: string }>(req);
  if (b.action === "schedule") return updateSchedule(b as Parameters<typeof updateSchedule>[0]);
  if (b.action === "book") return addOfflineBooking(b as unknown as OfflineInput);
  if (b.action === "confirm" && b.id) return confirmOfflinePayment(b.id, String(b.method));
  if (b.action === "cancel" && b.id) return adminCancel(b.id);
  throw new BookingError(400, "Unknown action.");
});
