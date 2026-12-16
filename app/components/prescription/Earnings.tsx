"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { inr } from "@/lib/booking/core";
import { METHODS, byService, csv, financialYear, monthly, sum, type Txn } from "@/lib/earnings";
import { DashboardShell, PAD } from "./DashboardShell";

type Row = Txn & { clientKey: string };
type Data = { txns: Row[]; today: string; demo: boolean; testMoney: boolean; online: boolean };

const card = "rounded-2xl bg-white p-6 shadow-[0_10px_30px_-18px_rgba(59,29,18,0.35)]";
const outline = "rounded-xl border border-[#e3c48a] bg-[#fdfaf4] px-4 py-2.5 text-sm font-semibold hover:bg-[#fdf1d8] disabled:opacity-50";
const input = "w-full rounded-xl border border-[#e7d6c0] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#c8902c]";
const monthName = (key: string, long = false) =>
  new Date(`${key}-01T00:00:00Z`).toLocaleDateString("en-IN", { month: long ? "long" : "short", year: long ? "numeric" : undefined, timeZone: "UTC" });
const dayName = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const short = (n: number) => (n >= 1000 ? `₹${+(n / 1000).toFixed(1)}k` : inr(n));

function download(name: string, rows: (string | number)[][]) {
  const url = URL.createObjectURL(new Blob(["﻿" + csv(rows)], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function Earnings() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState("");
  const [all, setAll] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/earnings", { cache: "no-store" });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      setData(j);
      setError("");
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "Could not load earnings.");
    }
  }, []);

  // refresh when the tab is opened again and once a minute, so new payments appear
  useEffect(() => {
    load();
    const t = setInterval(load, 60_000);
    window.addEventListener("focus", load);
    return () => { clearInterval(t); window.removeEventListener("focus", load); };
  }, [load]);

  const send = async (method: "POST" | "DELETE", body: unknown) => {
    const r = await fetch("/api/earnings", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || "Could not save.");
    await load();
  };

  const save = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    setBusy(true);
    setFormError("");
    try {
      await send("POST", Object.fromEntries(new FormData(form)));
      form.reset();
      setAdding(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not save.");
    }
    setBusy(false);
  };

  const remove = async (t: Row) => {
    if (!confirm(`Delete ${inr(t.net)} from ${t.client}?`)) return;
    try { await send("DELETE", { id: t.id }); } catch (err) { setError(err instanceof Error ? err.message : "Could not delete."); }
  };

  const txns = data?.txns ?? [];
  const today = data?.today ?? "";
  const month = today.slice(0, 7);
  const thisMonth = txns.filter((t) => t.date.startsWith(month));
  const fy = today ? financialYear(today) : null;
  const fyTxns = fy ? txns.filter((t) => t.date >= fy.from && t.date <= fy.to) : [];
  const months = today ? monthly(txns, today) : [];
  const max = Math.max(1, ...months.map((m) => m.total));
  const services = byService(thisMonth);
  const pending = txns.filter((t) => t.refundPending);

  const exportTxns = () => download(`transactions-${today}.csv`, [
    ["Date", "Client", "Mobile", "Service", "Paid via", "Received", "Refunded", "Net", "Refund status"],
    ...txns.map((t) => [t.date, t.client, t.mobile, t.service, t.via, t.gross, t.refunded, t.net, t.refundPending ? "Pending" : ""]),
  ]);
  const exportYear = () => {
    if (!fy) return;
    const rows = Array.from({ length: 12 }, (_, i) => {
      const key = new Date(Date.UTC(Number(fy.from.slice(0, 4)), 3 + i, 1)).toISOString().slice(0, 7);
      const t = fyTxns.filter((x) => x.date.startsWith(key));
      return [monthName(key, true), t.reduce((n, x) => n + x.gross, 0), t.reduce((n, x) => n + x.refunded, 0), sum(t)];
    });
    download(`income-FY-${fy.label}.csv`, [
      ["Month", "Received", "Refunded", "Net income"], ...rows,
      ["Total", fyTxns.reduce((n, x) => n + x.gross, 0), fyTxns.reduce((n, x) => n + x.refunded, 0), sum(fyTxns)],
    ]);
  };

  return (
    <DashboardShell active="Earnings">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-serif text-4xl font-bold">Earnings</h1>
          <p className="mt-1 text-sm text-[#6b5446]">{today ? monthName(month, true) : "Loading…"}{data?.demo ? " · demo mode" : ""}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className={outline} onClick={() => setAdding((v) => !v)} aria-expanded={adding}>+ Record payment</button>
          <button className={outline} onClick={exportTxns} disabled={!txns.length}>Transaction CSV</button>
          <button className={outline} onClick={exportYear} disabled={!fyTxns.length}>Income for ITR{fy ? ` (FY ${fy.label})` : ""}</button>
        </div>
      </div>

      {error && <p role="alert" className="mt-4 rounded-xl bg-[#fef4f1] p-4 text-sm text-[#8b2222]">{error} <button onClick={load} className="underline">Retry</button></p>}
      {data?.demo && <p className="mt-4 rounded-xl bg-[#fdf1d8] p-4 text-sm">Demo mode: entries are temporary. Set DEMO_MODE=false and MONGODB_URI to keep real records.</p>}
      {data?.testMoney && <p className="mt-4 rounded-xl bg-[#fdf1d8] p-4 text-sm">Online payments are in test mode, so online amounts here are not real money.</p>}

      {adding && (
        <form onSubmit={save} className={`${card} mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3`}>
          <input className={input} name="client" placeholder="Client name" aria-label="Client name" required />
          <input className={input} name="mobile" placeholder="Mobile (links to client profile)" aria-label="Mobile" inputMode="tel" />
          <input className={input} name="service" placeholder="Service" aria-label="Service" required />
          <input className={input} name="amount" type="number" min={1} step={1} placeholder="Amount (₹)" aria-label="Amount in rupees" required />
          <select className={input} name="method" aria-label="Paid via">{METHODS.map((m) => <option key={m}>{m}</option>)}</select>
          <input className={input} name="date" type="date" defaultValue={today} max={today} aria-label="Payment date" required />
          <button disabled={busy} className="rounded-xl bg-[#d99a2b] px-4 py-2.5 text-sm font-bold disabled:opacity-60">{busy ? "Saving…" : "Save payment"}</button>
          {formError && <p role="alert" className="text-sm text-[#8b2222] sm:col-span-2">{formError}</p>}
        </form>
      )}

      {data && (
        <>
          <div className="mt-6 grid gap-4 md:grid-cols-3">
            <section className={card}>
              <p className="text-sm text-[#6b5446]">Earned this month</p>
              <p className="mt-3 font-serif text-3xl font-bold">{inr(sum(thisMonth))}</p>
              <p className="mt-1 text-xs text-[#6b5446]">{thisMonth.length} payment{thisMonth.length === 1 ? "" : "s"} in {Number(today.slice(8))} days</p>
            </section>
            <section className={card}>
              <p className="text-sm text-[#6b5446]">Earned this financial year</p>
              <p className="mt-3 font-serif text-3xl font-bold">{inr(sum(fyTxns))}</p>
              <p className="mt-1 text-xs text-[#6b5446]">After refunds, before gateway fees</p>
            </section>
            <section className={card}>
              <p className="text-sm text-[#6b5446]">Payouts and refunds</p>
              <p className="mt-3 text-sm">Online payments are settled to your bank by Cashfree.</p>
              <a href="https://merchant.cashfree.com" target="_blank" rel="noreferrer" className={`${outline} mt-3 inline-block`}>View settlements ↗</a>
              {pending.length > 0 && <p className="mt-3 text-sm font-semibold text-[#8b2222]">{pending.length} refund{pending.length === 1 ? "" : "s"} pending: {inr(pending.reduce((n, t) => n + t.refunded, 0))}</p>}
            </section>
          </div>

          <div className="mt-4 grid gap-4 xl:grid-cols-2">
            <section className={card}>
              <h2 className="font-serif text-lg font-bold">Revenue by month</h2>
              <div className="mt-4 flex h-44 items-end gap-3">
                {months.map((m) => (
                  <div key={m.month} className="flex h-full flex-1 flex-col items-center justify-end gap-1 text-xs text-[#6b5446]">
                    <span>{short(m.total)}</span>
                    <div className="w-full rounded-md bg-[#c8902c]" style={{ height: `${(Math.max(0, m.total) / max) * 70}%` }} />
                    <span>{monthName(m.month)}</span>
                  </div>
                ))}
              </div>
            </section>
            <section className={card}>
              <h2 className="font-serif text-lg font-bold">By service, this month</h2>
              {!services.length && <p className="mt-4 text-sm text-[#6b5446]">No payments yet this month.</p>}
              {services.map((s) => (
                <div key={s.service} className="mt-4">
                  <div className="flex justify-between gap-3 text-sm"><span>{s.service}</span><span>{inr(s.total)} · {s.percent}%</span></div>
                  <div className="mt-2 h-1.5 rounded-full bg-[#f4ead5]"><div className="h-full rounded-full bg-[#c8902c]" style={{ width: `${s.percent}%` }} /></div>
                </div>
              ))}
            </section>
          </div>

          <section className={`${card} mt-4`}>
            <h2 className="font-serif text-lg font-bold">{all ? "All transactions" : "Recent transactions"}</h2>
            {!txns.length ? (
              <p className="mt-4 text-sm text-[#6b5446]">No payments yet. Paid bookings from your booking page appear here automatically.{!data.online && " Online payments are not set up yet."}</p>
            ) : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-sm">
                  <thead><tr className="border-b border-[#f0e4d0]">{["Date", "Client", "Service", "Paid via", "Amount", ""].map((h, i) => <th key={i} className="px-2 py-2 font-medium">{h}</th>)}</tr></thead>
                  <tbody>
                    {(all ? txns : txns.slice(0, 10)).map((t) => (
                      <tr key={t.id} className="border-b border-[#f6eddc]">
                        <td className="px-2 py-3">{dayName(t.date)}</td>
                        <td className="px-2 py-3">{t.clientKey ? <a className="font-medium text-[#8b2222] hover:underline" href={`${PAD}/clients/profile?key=${encodeURIComponent(t.clientKey)}`}>{t.client}</a> : t.client}</td>
                        <td className="px-2 py-3">{t.service}</td>
                        <td className="px-2 py-3">{t.via}</td>
                        <td className="px-2 py-3">{inr(t.net)}{t.refunded > 0 && <span className="block text-xs text-[#8b2222]">{inr(t.refunded)} refund{t.refundPending ? " pending" : "ed"}</span>}</td>
                        <td className="px-2 py-3 text-right">{t.manual && <button onClick={() => remove(t)} className="text-xs text-[#8b2222] hover:underline">Delete</button>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {txns.length > 10 && <button className={`${outline} mt-4`} onClick={() => setAll((v) => !v)}>{all ? "Show recent" : `Show all ${txns.length}`}</button>}
          </section>
        </>
      )}
    </DashboardShell>
  );
}
