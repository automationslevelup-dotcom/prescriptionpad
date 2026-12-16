import crypto from "crypto";
import { BookingError, handle, readJson, requireAdmin } from "@/lib/booking/http";
import { listPaidAppointments } from "@/lib/booking/store";
import { cashfreeEnv, payMode } from "@/lib/booking/payments";
import { dateKeyIST, isDateKey, normalizePhone } from "@/lib/booking/core";
import { METHODS, toTxns, type Method } from "@/lib/earnings";
import { addManual, deleteManual, listManual } from "@/lib/manualPayments";
import { readConsultations } from "@/lib/prescriptions";
import { clientKeyOf } from "@/lib/clientKey";
import { DEMO } from "@/lib/demo";

export const dynamic = "force-dynamic";

export const GET = () => handle(async () => {
  await requireAdmin("earnings");
  const [appts, manual, records] = await Promise.all([listPaidAppointments(), listManual(), readConsultations()]);
  // last 10 digits of mobile → existing client profile
  const profiles = new Map<string, string>();
  for (const r of records) {
    const m = (r.mobile || "").replace(/\D/g, "").slice(-10);
    if (m.length === 10 && !profiles.has(m)) profiles.set(m, clientKeyOf(r));
  }
  const txns = toTxns(appts, manual, DEMO).map((t) => ({ ...t, clientKey: profiles.get(t.mobile.slice(-10)) ?? "" }));
  const mode = payMode();
  const testMoney = mode === "mock" || (mode === "cashfree" && cashfreeEnv() === "sandbox");
  return { txns, today: dateKeyIST(Date.now()), demo: DEMO, testMoney, online: mode !== "off" };
});

export const POST = (req: Request) => handle(async () => {
  await requireAdmin("earnings");
  const b = await readJson<Record<string, unknown>>(req);
  const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const client = text(b.client, 80), service = text(b.service, 60), rawMobile = text(b.mobile, 20);
  const date = text(b.date, 10), amount = Number(b.amount), method = b.method as Method;
  const mobile = rawMobile ? normalizePhone(rawMobile) : "";
  if (client.length < 2) throw new BookingError(400, "Enter the client's name.");
  if (mobile === null) throw new BookingError(400, "Enter a valid 10-digit mobile, or leave it blank.");
  if (service.length < 2) throw new BookingError(400, "Enter the service.");
  if (!Number.isInteger(amount) || amount < 1 || amount > 1_000_000) throw new BookingError(400, "Enter the amount in whole rupees.");
  if (!METHODS.includes(method)) throw new BookingError(400, "Choose how you were paid.");
  if (!isDateKey(date) || date > dateKeyIST(Date.now())) throw new BookingError(400, "Choose a date that is today or earlier.");
  await addManual({ id: `mp_${crypto.randomBytes(9).toString("base64url")}`, date, client, mobile, service, amount, method, createdAt: new Date().toISOString() });
  return { ok: true };
});

export const DELETE = (req: Request) => handle(async () => {
  await requireAdmin("earnings");
  const { id } = await readJson<{ id?: string }>(req);
  if (!id) throw new BookingError(400, "Missing id.");
  await deleteManual(String(id));
  return { ok: true };
});
