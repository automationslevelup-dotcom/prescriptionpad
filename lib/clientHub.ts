/** One client list built from online bookings, walk-ins, recorded payments and prescriptions. PURE code. */
import { dateKeyIST, type Appointment } from "./booking/core";
import { clientKeyOf } from "./clientKey";
import { toTxns, type ManualPayment } from "./earnings";
import type { Consultation } from "./prescriptions";

export const SOURCES: Record<string, string> = { online: "Online booking", walkin: "Walk-in", phone: "Call-in", referral: "Referral" };

export interface HubClient {
  key: string; name: string; phone: string; gender: string; dob: string; tob: string; place: string;
  source: string; sessions: number; spend: number; hasRecord: boolean;
  history: { date: string; label: string }[];
}

const ten = (m: string) => (m || "").replace(/\D/g, "").slice(-10);

export function buildClients(
  appts: Appointment[], records: Consultation[], manual: ManualPayment[],
  sources: Record<string, string>, includeMock: boolean,
): HubClient[] {
  const map = new Map<string, HubClient & { first: string }>();
  const byName = (name: string, dob: string) => clientKeyOf({ patientName: name, dob });
  const get = (id: string, key: string, name: string, phone: string) => {
    let c = map.get(id);
    if (!c) map.set(id, (c = { key, name, phone, gender: "", dob: "", tob: "", place: "", source: "", first: "9999", sessions: 0, spend: 0, hasRecord: false, history: [] }));
    return c;
  };
  const note = (c: HubClient & { first: string }, date: string, source: string) => { if (date < c.first) { c.first = date; c.source = source; } };
  const fill = (c: HubClient, d: Partial<HubClient>) => { for (const k of ["gender", "dob", "tob", "place", "phone"] as const) if (!c[k] && d[k]) c[k] = d[k]!; };

  // newest first, so the latest saved birth details win
  for (const r of [...records].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))) {
    const c = get(ten(r.mobile) || byName(r.patientName, r.dob), clientKeyOf(r), r.patientName, r.mobile);
    c.hasRecord = true;
    fill(c, { gender: r.gender, dob: r.dob, tob: r.tob, place: r.place });
  }
  for (const a of [...appts].sort((x, y) => (x.start < y.start ? 1 : -1))) {
    // unpaid online holds are not clients yet
    if (a.status === "held" || a.status === "expired") continue;
    const id = ten(a.client.phone);
    const c = get(id, id, a.client.name, a.client.phone);
    fill(c, { dob: a.client.dob, tob: a.client.tob, place: a.client.pob, phone: a.client.phone });
    note(c, dateKeyIST(Date.parse(a.createdAt)), SOURCES[a.source ?? "online"]);
    if (a.status === "confirmed") c.history.push({ date: dateKeyIST(Date.parse(a.start)), label: a.serviceName });
  }
  for (const m of manual) {
    const id = m.mobile || byName(m.client, "");
    const c = get(id, id, m.client, m.mobile);
    note(c, m.date, SOURCES.walkin);
    c.history.push({ date: m.date, label: m.service });
  }
  // a prescription with no booking or payment that day is also a session
  for (const r of records) {
    if (!(r.kundali || r.rows?.length || r.gemstones?.length)) continue;
    const c = map.get(ten(r.mobile) || byName(r.patientName, r.dob))!;
    const date = dateKeyIST(Date.parse(r.createdAt));
    if (!c.history.some((h) => h.date === date)) c.history.push({ date, label: "Prescription" });
  }
  for (const t of toTxns(appts, manual, includeMock)) {
    const c = map.get(ten(t.mobile) || byName(t.client, ""));
    if (c) c.spend += t.net;
  }
  return [...map.values()].map(({ first, ...c }) => {
    void first;
    c.history.sort((a, b) => (a.date < b.date ? 1 : -1));
    return { ...c, source: sources[c.key] || c.source || "Added by you", sessions: c.history.length };
  }).sort((a, b) => (b.history[0]?.date ?? "").localeCompare(a.history[0]?.date ?? "") || a.name.localeCompare(b.name));
}

/** Birthdays in the next `within` days (29 Feb is shown on 1 March in other years). */
export function upcomingBirthdays(clients: HubClient[], today: string, within = 30) {
  const t = Date.parse(today);
  const year = Number(today.slice(0, 4));
  return clients
    .filter((c) => /^\d{4}-\d{2}-\d{2}$/.test(c.dob))
    .map((c) => {
      const [, m, d] = c.dob.split("-").map(Number);
      let next = Date.UTC(year, m - 1, d);
      if (next < t) next = Date.UTC(year + 1, m - 1, d);
      return { key: c.key, name: c.name, phone: c.phone, date: new Date(next).toISOString().slice(0, 10), days: Math.round((next - t) / 86400000) };
    })
    .filter((b) => b.days <= within)
    .sort((a, b) => a.days - b.days);
}
