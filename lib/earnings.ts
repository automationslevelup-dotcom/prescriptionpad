/** Earnings maths — PURE code. Money is counted on the day it was received (IST). */
import { dateKeyIST, type Appointment } from "./booking/core";

export const METHODS = ["UPI QR", "Cash", "Bank transfer"] as const;
export type Method = (typeof METHODS)[number];

/** A payment taken outside the booking page, typed in by the astrologer. */
export interface ManualPayment {
  id: string;
  date: string; // YYYY-MM-DD
  client: string;
  mobile: string;
  service: string;
  amount: number;
  method: Method;
  createdAt: string;
}

export interface Txn {
  id: string;
  date: string;
  client: string;
  mobile: string;
  service: string;
  via: "Online" | Method;
  gross: number;
  refunded: number;
  net: number;
  refundPending: boolean;
  manual: boolean;
}

/** Only money actually received: a paid online booking, or a manual entry. */
export function toTxns(appts: Appointment[], manual: ManualPayment[], includeMock: boolean): Txn[] {
  const online: Txn[] = appts
    .filter((a) => a.payment.paidAt && a.total > 0 && (includeMock || a.payment.provider !== "mock"))
    .map((a) => {
      const refunded = a.refund && a.refund.status !== "none" ? Math.min(a.refund.amount, a.total) : 0;
      return {
        id: a.id, date: dateKeyIST(Date.parse(a.payment.paidAt!)), client: a.client.name, mobile: a.client.phone,
        service: a.serviceName, via: a.payment.provider === "offline" ? (a.payment.method as Method) : "Online", gross: a.total, refunded, net: a.total - refunded,
        refundPending: a.refund?.status === "pending", manual: false,
      };
    });
  const offline: Txn[] = manual.map((m) => ({
    id: m.id, date: m.date, client: m.client, mobile: m.mobile, service: m.service, via: m.method,
    gross: m.amount, refunded: 0, net: m.amount, refundPending: false, manual: true,
  }));
  return [...online, ...offline].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

export const sum = (t: Txn[]) => t.reduce((n, x) => n + x.net, 0);

/** The last `n` months ending with the month of `today`, oldest first. */
export function monthly(t: Txn[], today: string, n = 6): { month: string; total: number }[] {
  const [y, m] = today.split("-").map(Number);
  return Array.from({ length: n }, (_, i) => {
    const month = new Date(Date.UTC(y, m - n + i, 1)).toISOString().slice(0, 7);
    return { month, total: sum(t.filter((x) => x.date.startsWith(month))) };
  });
}

export function byService(t: Txn[]): { service: string; total: number; percent: number }[] {
  const map = new Map<string, number>();
  for (const x of t) if (x.net > 0) map.set(x.service, (map.get(x.service) ?? 0) + x.net);
  const all = [...map.values()].reduce((a, b) => a + b, 0);
  return [...map].map(([service, total]) => ({ service, total, percent: Math.round((total * 100) / all) })).sort((a, b) => b.total - a.total);
}

/** Indian financial year (1 April – 31 March) containing `today`. */
export function financialYear(today: string): { label: string; from: string; to: string } {
  const [y, m] = today.split("-").map(Number);
  const s = m >= 4 ? y : y - 1;
  return { label: `${s}-${String(s + 1).slice(2)}`, from: `${s}-04-01`, to: `${s + 1}-03-31` };
}

/** CSV cell; neutralises spreadsheet formulas typed into a client name. */
const cell = (v: string | number) => {
  let s = String(v);
  if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
};
export const csv = (rows: (string | number)[][]) => rows.map((r) => r.map(cell).join(",")).join("\r\n");
