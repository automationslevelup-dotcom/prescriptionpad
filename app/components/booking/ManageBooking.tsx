"use client";

import { useCallback, useEffect, useState } from "react";
import { type Appointment, type Slot, fmtDate, fmtDateTime, inr, rulesSummary } from "@/lib/booking/core";
import { Avatar, Notice, api, btnGhost, btnPrimary, errMsg } from "./ui";

type Booking = Omit<Appointment, "token" | "cells" | "active">;
interface View {
  booking: Booking;
  astrologer: { name: string; photo: string; whatsapp: string; slug: string };
  canReschedule: boolean;
  canCancel: boolean;
  refundIfCancelNow: { percent: number; amount: number };
}

export function ManageBooking({ id, token }: { id: string; token: string }) {
  const [v, setV] = useState<View | null>(null);
  const [err, setErr] = useState("");
  const [mode, setMode] = useState<"view" | "reschedule" | "cancel">("view");
  const [days, setDays] = useState<{ date: string; slots: Slot[] }[] | null>(null);
  const [date, setDate] = useState("");
  const [pick, setPick] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  const q = `/api/book/manage/${encodeURIComponent(id)}?t=${encodeURIComponent(token)}`;
  useEffect(() => {
    api<View>(q).then(setV).catch((e) => setErr(errMsg(e)));
  }, [q]);

  const openReschedule = useCallback(async () => {
    setMode("reschedule"); setPick(""); setErr(""); setDays(null);
    try {
      const list = await api<{ date: string; slots: Slot[] }[]>(`${q}&slots=1`);
      setDays(list); setDate(list[0]?.date ?? "");
    } catch (e) { setErr(errMsg(e)); setDays([]); }
  }, [q]);

  async function act(action: "cancel" | "reschedule") {
    setBusy(true); setErr("");
    try {
      const nv = await api<View>(`/api/book/manage/${encodeURIComponent(id)}`, { method: "POST", body: JSON.stringify({ t: token, action, start: pick }) });
      setV(nv); setMode("view");
      setMsg(action === "cancel" ? "Your booking is cancelled." : "Your booking has been moved to the new time.");
    } catch (e) {
      setErr(errMsg(e));
      if (action === "reschedule") void openReschedule();
    } finally { setBusy(false); }
  }

  if (!v) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center text-[#3b1d12]">
        {err ? <Notice tone="error">{err}</Notice> : <p className="text-sm text-[#3b1d12]/60">Loading your booking…</p>}
      </div>
    );
  }
  const b = v.booking;
  const cancelled = b.status === "cancelled";
  const past = Date.parse(b.start) <= Date.now();
  const slotsOfDay = days?.find((d) => d.date === date)?.slots ?? [];

  return (
    <div className="mx-auto w-full max-w-md space-y-4 px-4 pb-16 pt-8 text-[#3b1d12]">
      <header className="flex flex-col items-center text-center">
        <Avatar src={v.astrologer.photo} name={v.astrologer.name} size={72} />
        <p className="mt-2 font-serif text-xl">{v.astrologer.name}</p>
      </header>

      {err && <Notice tone="error">{err}</Notice>}
      {msg && <Notice tone="ok">{msg}</Notice>}

      <section className="space-y-2 rounded-2xl border border-[#e4d2b4] bg-white p-4 text-[14px]">
        <div className="flex items-center justify-between">
          <h1 className="font-semibold">{b.serviceName}</h1>
          <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide ${cancelled ? "bg-red-100 text-red-800" : past ? "bg-slate-100 text-slate-700" : "bg-emerald-100 text-emerald-800"}`}>
            {cancelled ? "Cancelled" : past ? "Completed" : "Confirmed"}
          </span>
        </div>
        <p className="text-[15px] font-semibold">{fmtDateTime(b.start)}</p>
        <p className="text-[#3b1d12]/65">{b.durationMin} min · for {b.client.name}</p>
        <p className="text-[#3b1d12]/65">Paid {inr(b.total)}{b.coupon ? ` (coupon ${b.coupon})` : ""} · Ref {b.id.slice(-6).toUpperCase()}</p>
        {b.reschedules > 0 && <p className="text-xs text-[#3b1d12]/55">Rescheduled {b.reschedules} time{b.reschedules > 1 ? "s" : ""}</p>}
        {cancelled && b.refund && (
          <p className="rounded-lg bg-[#fff8e8] p-2.5 text-[13px]">
            {b.refund.amount > 0
              ? b.refund.status === "processed"
                ? `Refund of ${inr(b.refund.amount)} (${b.refund.percent}%) has been issued — it reaches your account in 5–7 working days.`
                : `Refund of ${inr(b.refund.amount)} (${b.refund.percent}%) is being processed.`
              : "No refund applies under the cancellation policy."}
          </p>
        )}
      </section>

      {mode === "view" && !cancelled && !past && (
        <div className="space-y-2">
          <button className={btnPrimary} disabled={!v.canReschedule} onClick={openReschedule}>Reschedule</button>
          {!v.canReschedule && <p className="text-center text-[12.5px] text-[#3b1d12]/60">Rescheduling is closed ({b.reschedules >= b.rules.maxReschedules ? "limit reached" : `less than ${b.rules.rescheduleHours}h to go`}).</p>}
          <button className={`${btnGhost} w-full !text-red-800`} disabled={!v.canCancel} onClick={() => setMode("cancel")}>Cancel booking</button>
        </div>
      )}

      {mode === "reschedule" && (
        <section className="space-y-3">
          <h2 className="font-serif text-lg">Pick a new time</h2>
          {days === null && <p className="py-6 text-center text-sm text-[#3b1d12]/60">Loading times…</p>}
          {days && days.length === 0 && <Notice>No free times right now.</Notice>}
          {days && days.length > 0 && (
            <>
              <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
                {days.map((d) => {
                  const on = d.date === date;
                  const [wd, dm] = fmtDate(d.date).split(", ");
                  return (
                    <button key={d.date} onClick={() => { setDate(d.date); setPick(""); }} aria-pressed={on}
                      className={`min-w-[74px] shrink-0 rounded-xl border px-3 py-2 text-center ${on ? "border-[#8b2222] bg-[#8b2222] text-white" : "border-[#e4d2b4] bg-white"}`}>
                      <span className="block text-[11px] font-semibold uppercase tracking-wider opacity-80">{wd}</span>
                      <span className="block text-[14px] font-semibold">{dm}</span>
                    </button>
                  );
                })}
              </div>
              <div className="grid grid-cols-3 gap-2">
                {slotsOfDay.map((s) => (
                  <button key={s.start} onClick={() => setPick(s.start)} aria-pressed={pick === s.start}
                    className={`rounded-xl border px-2 py-3 text-[14px] font-semibold ${pick === s.start ? "border-[#8b2222] bg-[#8b2222] text-white" : "border-[#e4d2b4] bg-white"}`}>{s.label}</button>
                ))}
              </div>
            </>
          )}
          <div className="flex gap-2">
            <button className={btnGhost} onClick={() => setMode("view")}>Back</button>
            <button className={btnPrimary} disabled={!pick || busy} onClick={() => act("reschedule")}>{busy ? "Moving…" : "Confirm new time"}</button>
          </div>
        </section>
      )}

      {mode === "cancel" && (
        <section className="space-y-3 rounded-2xl border border-red-200 bg-red-50 p-4">
          <h2 className="font-semibold text-red-900">Cancel this booking?</h2>
          <p className="text-[14px] text-red-900">
            {v.refundIfCancelNow.amount > 0
              ? <>You&apos;ll get a refund of <b>{inr(v.refundIfCancelNow.amount)}</b> ({v.refundIfCancelNow.percent}%).</>
              : <>Under the policy, <b>no refund</b> applies this close to the session.</>}
          </p>
          <div className="flex gap-2">
            <button className={btnGhost} onClick={() => setMode("view")}>Keep booking</button>
            <button className="inline-flex w-full items-center justify-center rounded-xl bg-red-700 px-5 py-3 text-[15px] font-semibold text-white disabled:opacity-50" disabled={busy} onClick={() => act("cancel")}>{busy ? "Cancelling…" : "Yes, cancel"}</button>
          </div>
        </section>
      )}

      <details className="rounded-2xl border border-[#e4d2b4] bg-white/60 p-3.5 text-[13px]">
        <summary className="cursor-pointer font-semibold">Reschedule &amp; refund policy</summary>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-[#3b1d12]/80">{rulesSummary(b.rules).map((t) => <li key={t}>{t}</li>)}</ul>
      </details>
      {v.astrologer.whatsapp && <a className={`${btnGhost} w-full`} href={`https://wa.me/91${v.astrologer.whatsapp.slice(-10)}`}>Message on WhatsApp</a>}
    </div>
  );
}
