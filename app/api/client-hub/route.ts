import { BookingError, handle, readJson, requireAdmin } from "@/lib/booking/http";
import { listAllAppointments, readProfileDoc } from "@/lib/booking/store";
import { dateKeyIST, isDateKey, isHHMM, normalizePhone } from "@/lib/booking/core";
import { listManual } from "@/lib/manualPayments";
import { addConsultation, readConsultations } from "@/lib/prescriptions";
import { getClientProfile, saveClientProfile } from "@/lib/clientProfiles";
import { SOURCES, buildClients } from "@/lib/clientHub";
import { newId } from "@/lib/cms";
import { DEMO } from "@/lib/demo";

export const dynamic = "force-dynamic";

export const GET = () => handle(async () => {
  await requireAdmin("clientHub");
  const [appts, records, manual, doc] = await Promise.all([listAllAppointments(), readConsultations(), listManual(), readProfileDoc()]);
  const clients = buildClients(appts, records, manual, {}, DEMO);
  // the source chosen in "Add client" wins
  await Promise.all(clients.filter((c) => c.hasRecord).map(async (c) => { c.source = (await getClientProfile(c.key)).source || c.source; }));
  return { clients, today: dateKeyIST(Date.now()), myWhatsapp: (doc.published ?? doc.draft)?.whatsapp ?? "" };
});

export const POST = (req: Request) => handle(async () => {
  await requireAdmin("clientHub");
  const b = await readJson<Record<string, unknown>>(req);
  const s = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");
  const name = s(b.name, 80), mobile = normalizePhone(s(b.mobile, 20)), dob = s(b.dob, 10), tob = s(b.tob, 5);
  if (name.length < 2) throw new BookingError(400, "Enter the client's name.");
  if (!mobile) throw new BookingError(400, "Enter a valid 10-digit mobile number.");
  if (dob && (!isDateKey(dob) || dob > dateKeyIST(Date.now()))) throw new BookingError(400, "Enter a valid date of birth.");
  const records = await readConsultations();
  if (records.some((r) => r.mobile.replace(/\D/g, "").slice(-10) === mobile)) throw new BookingError(409, "A client with this mobile number is already saved.");
  await addConsultation({
    id: newId("rx"), patientName: name, mobile, gender: s(b.gender, 10), dob, tob: isHHMM(tob) ? tob : "", place: s(b.place, 80),
    astrologer: "Jyotish Studio", mahadasha: "", antardasha: "", pratyantar: "", dosha: "", yog: "", kundali: null,
    rows: [], gemstones: [], anushthan: [], notes: "", createdAt: new Date().toISOString(),
  });
  const source = SOURCES[s(b.source, 10)] ?? SOURCES.walkin;
  await saveClientProfile({ ...(await getClientProfile(mobile)), source });
  return { ok: true };
});
