"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { DAY_NAMES, addDays, fmtTime, inr, type DayWindow } from "@/lib/booking/core";
import { METHODS } from "@/lib/earnings";
import { api, errMsg } from "../booking/ui";
import { DashboardShell, PAD } from "./DashboardShell";
import { card, outline, gold, input, fmtDay } from "./hubUi";

interface Appt { id: string; date: string; time: string; name: string; phone: string; service: string; total: number; source: string; held: boolean; paid: boolean; offline: boolean }
interface Data {
  today: string; from: string; published: boolean;
  days: { date: string; state: "open" | "off" | "blocked" | "holiday"; booked: Appt[]; open: { start: string; label: string }[] }[];
  toConfirm: Appt[]; weekly: DayWindow[]; blockedDates: string[]; holidayUntil: string;
  services: { id: string; name: string; price: number; durationMin: number }[];
}

const to24 = (iso: string) => new Date(Date.parse(iso) + 330 * 60000).toISOString().slice(11, 16);
const clock = (hhmm: string) => fmtTime(Date.parse(`1970-01-01T${hhmm}:00Z`) - 330 * 60000);
const ORDER = [1, 2, 3, 4, 5, 6, 0]; // Monday first

export function CalendarView() {
  const [data, setData] = useState<Data | null>(null);
  const [from, setFrom] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [panel, setPanel] = useState<"" | "block" | "book" | "hours">("");
  const [slot, setSlot] = useState({ date: "", time: "" });
  const [picked, setPicked] = useState<Appt | null>(null);
  const [hours, setHours] = useState<DayWindow[]>([]);
  const [resume, setResume] = useState("");
  const [method, setMethod] = useState<string>(METHODS[0]);

  const load = useCallback(() => api<Data>(`/api/calendar${from ? `?from=${from}` : ""}`).then((d) => { setData(d); setError(""); }).catch((e) => setError(errMsg(e))), [from]);
  useEffect(() => {
    load();
    window.addEventListener("focus", load);
    const t = setInterval(load, 60_000);
    return () => { window.removeEventListener("focus", load); clearInterval(t); };
  }, [load]);

  const act = async (body: object) => {
    setBusy(true); setError("");
    try {
      await api("/api/calendar", { method: "POST", body: JSON.stringify(body) });
      await load();
      setBusy(false);
      return true;
    } catch (e) { setError(errMsg(e)); setBusy(false); return false; }
  };

  const openBook = (date: string, time: string) => { setSlot({ date, time }); setPanel("book"); setPicked(null); window.scrollTo({ top: 0, behavior: "smooth" }); };
  const openHours = () => { if (data) setHours(data.weekly.map((w) => ({ ...w }))); setPanel("hours"); window.scrollTo({ top: 0, behavior: "smooth" }); };

  const submitBlock = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (await act({ action: "schedule", block: new FormData(e.currentTarget).get("date") })) setPanel("");
  };
  const submitBook = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (await act({ action: "book", ...Object.fromEntries(new FormData(e.currentTarget)) })) setPanel("");
  };
  const cancel = async (a: Appt) => {
    const q = a.offline ? `Cancel ${a.name}'s booking?${a.paid ? ` Return ${inr(a.total)} to the client yourself.` : ""}` : `Cancel ${a.name}'s booking and refund ${inr(a.total)} in full?`;
    if (confirm(q) && (await act({ action: "cancel", id: a.id }))) setPicked(null);
  };

  const hourRows = () => {
    if (!data) return [];
    const rows: { first: number; last: number; text: string }[] = [];
    ORDER.forEach((day, i) => {
      const w = data.weekly[day];
      const text = w.enabled ? `${clock(w.start)} – ${clock(w.end)}` : "Off";
      const prev = rows[rows.length - 1];
      if (prev && prev.text === text) prev.last = i;
      else rows.push({ first: i, last: i, text });
    });
    const name = (i: number) => DAY_NAMES[ORDER[i]];
    return rows.map((r) => ({ label: r.first === r.last ? name(r.first) : `${name(r.first).slice(0, 3)} – ${name(r.last).slice(0, 3)}`, text: r.text }));
  };

  const week = data ? `${fmtDay(data.from, { day: "numeric", month: "short" })} – ${fmtDay(addDays(data.from, 6), { day: "numeric", month: "long", year: "numeric" })}` : "Loading…";

  return (
    <DashboardShell active="Calendar">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-serif text-4xl font-bold">Calendar</h1>
          <p className="mt-1 text-sm text-[#6b5446]">{week}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className={outline} disabled={!data} onClick={() => setPanel(panel === "block" ? "" : "block")}>Block a date</button>
          <button className={gold} disabled={!data} onClick={() => openBook(data!.today, "")}>Add walk-in / phone booking</button>
        </div>
      </div>

      {error && <p role="alert" className="mt-4 rounded-xl bg-[#fef4f1] p-4 text-sm text-[#8b2222]">{error}</p>}
      {data && !data.published && <p className="mt-4 rounded-xl bg-[#fdf1d8] p-4 text-sm">Your booking page is not published yet. Changes are saved and apply when you <a className="underline" href={`${PAD}/booking`}>publish it</a>.</p>}

      {data && panel === "block" && (
        <form onSubmit={submitBlock} className={`${card} mt-4 flex flex-wrap items-end gap-3`}>
          <label className="text-sm">Date to block<input className={input} type="date" name="date" min={data.today} required /></label>
          <button className={gold} disabled={busy}>Block date</button>
          <p className="w-full text-xs text-[#6b5446]">Clients cannot book a blocked date. Bookings already made stay; cancel them separately.</p>
        </form>
      )}

      {data && panel === "book" && (
        <form key={`${slot.date}${slot.time}`} onSubmit={submitBook} className={`${card} mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4`}>
          <label className="text-xs">Name<input className={input} name="name" required /></label>
          <label className="text-xs">Mobile<input className={input} name="phone" inputMode="tel" required /></label>
          <label className="text-xs">Service<select className={input} name="serviceId">{data.services.map((s) => <option key={s.id} value={s.id}>{s.name} · {inr(s.price)} · {s.durationMin} min</option>)}</select></label>
          <label className="text-xs">Came by<select className={input} name="source"><option value="walkin">Walk-in</option><option value="phone">Phone call</option><option value="referral">Referral</option></select></label>
          <label className="text-xs">Date<input className={input} type="date" name="date" defaultValue={slot.date} min={data.today} required /></label>
          <label className="text-xs">Time<input className={input} type="time" name="time" step={900} defaultValue={slot.time} required /></label>
          <label className="text-xs">Date of birth (optional)<input className={input} type="date" name="dob" max={data.today} /></label>
          <label className="text-xs">Time of birth (optional)<input className={input} type="time" name="tob" /></label>
          <label className="text-xs">Place of birth (optional)<input className={input} name="pob" /></label>
          <div className="flex items-end gap-2"><button className={gold} disabled={busy}>{busy ? "Saving…" : "Book"}</button><button type="button" className={outline} onClick={() => setPanel("")}>Close</button></div>
        </form>
      )}

      {data && panel === "hours" && (
        <div className={`${card} mt-4`}>
          <h2 className="font-serif text-lg font-bold">Edit weekly hours</h2>
          {ORDER.map((i) => hours[i] && (
            <div key={i} className="mt-3 flex flex-wrap items-center gap-3 text-sm">
              <label className="flex w-32 items-center gap-2"><input type="checkbox" checked={hours[i].enabled} onChange={(e) => setHours(hours.map((w, n) => (n === i ? { ...w, enabled: e.target.checked } : w)))} />{DAY_NAMES[i]}</label>
              {hours[i].enabled ? (["start", "end"] as const).map((k) => <input key={k} aria-label={`${DAY_NAMES[i]} ${k}`} type="time" step={900} className={`${input} !w-auto`} value={hours[i][k]} onChange={(e) => setHours(hours.map((w, n) => (n === i ? { ...w, [k]: e.target.value } : w)))} />) : <span className="text-[#6b5446]">Off</span>}
            </div>
          ))}
          <div className="mt-4 flex gap-2"><button className={gold} disabled={busy} onClick={async () => { if (await act({ action: "schedule", weekly: hours })) setPanel(""); }}>Save hours</button><button className={outline} onClick={() => setPanel("")}>Cancel</button></div>
        </div>
      )}

      {data && (
        <>
          <section className={`${card} mt-4`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-serif text-lg font-bold">Your week</h2>
              <div className="flex gap-2">
                <button className={outline} aria-label="Previous week" onClick={() => setFrom(addDays(data.from, -7))}>‹</button>
                <button className={outline} onClick={() => setFrom("")}>This week</button>
                <button className={outline} aria-label="Next week" onClick={() => setFrom(addDays(data.from, 7))}>›</button>
              </div>
            </div>
            <div className="mt-3 overflow-x-auto">
              <div className="grid min-w-[720px] grid-cols-7 gap-2">
                {data.days.map((d) => (
                  <div key={d.date} className="space-y-2 text-xs">
                    <p className={`text-sm font-bold ${d.date === data.today ? "text-[#8b2222]" : ""}`}>{fmtDay(d.date, { weekday: "short" })} {Number(d.date.slice(8))}</p>
                    {d.state === "blocked" && <button disabled={busy} onClick={() => confirm(`Open ${d.date} for bookings again?`) && act({ action: "schedule", unblock: d.date })} className="w-full rounded-lg bg-[#efe2c8] p-2 text-left">Date blocked · unblock</button>}
                    {d.state === "holiday" && <p className="rounded-lg bg-[#efe2c8] p-2">Holiday</p>}
                    {d.state === "off" && <p className="rounded-lg bg-[#efe2c8] p-2">Weekly off</p>}
                    {[...d.booked.map((a) => ({ at: clock24(a.time), a, o: null })), ...d.open.map((o) => ({ at: to24(o.start), a: null, o }))]
                      .sort((x, y) => x.at.localeCompare(y.at))
                      .map(({ at, a, o }) => a ? (
                        <button key={a.id} onClick={() => setPicked(a)} className="w-full rounded-lg bg-[#f6e6c2] p-2 text-left hover:bg-[#f0dba8]">{at} {a.name}{a.source !== "online" ? ` · ${a.source === "walkin" ? "walk-in" : a.source}` : ""}{a.held ? " · paying" : ""}</button>
                      ) : (
                        <button key={o!.start} onClick={() => openBook(d.date, at)} className="w-full rounded-lg bg-[#faf6ee] p-2 text-left text-[#6b5446] hover:bg-[#fdf1d8]">{at} Open</button>
                      ))}
                  </div>
                ))}
              </div>
            </div>
            {picked && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e3c48a] p-4 text-sm">
                <p><b>{picked.name}</b> · {picked.service} · {fmtDay(picked.date, { day: "numeric", month: "short" })} {picked.time} · {inr(picked.total)} · {picked.paid ? "Paid" : "Not paid"} · <a className="text-[#8b2222] underline" href={`https://wa.me/91${picked.phone}`} target="_blank" rel="noreferrer">{picked.phone}</a></p>
                <div className="flex gap-2">{!picked.held && <button className={outline} disabled={busy} onClick={() => cancel(picked)}>Cancel booking</button>}<button className={outline} onClick={() => setPicked(null)}>Close</button></div>
              </div>
            )}
          </section>

          <div className="mt-4 grid items-start gap-4 lg:grid-cols-3">
            <section className={card}>
              <h2 className="font-serif text-lg font-bold">Weekly hours</h2>
              {hourRows().map((r) => <p key={r.label} className="mt-2 flex justify-between gap-3 border-t border-[#f6eddc] pt-2 text-sm"><span>{r.label}</span><span>{r.text}</span></p>)}
              <button className={`${outline} mt-3 w-full`} onClick={openHours}>Edit hours</button>
              {data.blockedDates.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">{data.blockedDates.map((d) => <button key={d} disabled={busy} aria-label={`Unblock ${d}`} onClick={() => act({ action: "schedule", unblock: d })} className="rounded-full bg-[#f3e6cb] px-3 py-1 text-xs">{fmtDay(d, { day: "numeric", month: "short" })} ✕</button>)}</div>
              )}
            </section>

            <section className={card}>
              <h2 className="font-serif text-lg font-bold">Holiday mode</h2>
              {data.holidayUntil ? (
                <>
                  <p className="mt-2 text-sm">On. Bookings resume on <b>{fmtDay(data.holidayUntil, { day: "numeric", month: "long", year: "numeric" })}</b>.</p>
                  <button className={`${gold} mt-3 w-full`} disabled={busy} onClick={() => act({ action: "schedule", holidayUntil: "" })}>Turn off holiday mode</button>
                </>
              ) : (
                <>
                  <p className="mt-2 text-sm">Bookings pause and resume on their own.</p>
                  <label className="mt-3 block text-sm">Resume bookings on<input className={`${input} mt-1`} type="date" min={addDays(data.today, 1)} value={resume} onChange={(e) => setResume(e.target.value)} /></label>
                  <button className={`${gold} mt-3 w-full`} disabled={busy || !resume} onClick={async () => { if (await act({ action: "schedule", holidayUntil: resume })) setResume(""); }}>Turn on holiday mode</button>
                </>
              )}
            </section>

            <section className={card}>
              <h2 className="font-serif text-lg font-bold">Payments to confirm</h2>
              {!data.toConfirm.length && <p className="mt-2 text-sm text-[#6b5446]">Nothing to confirm.</p>}
              {data.toConfirm.length > 0 && <label className="mt-2 block text-xs">Received by<select className={input} value={method} onChange={(e) => setMethod(e.target.value)}>{METHODS.map((m) => <option key={m}>{m}</option>)}</select></label>}
              {data.toConfirm.map((a) => (
                <div key={a.id} className="mt-2 flex items-center justify-between gap-2 border-t border-[#f6eddc] pt-2 text-sm">
                  <span>{a.name} · {inr(a.total)}<span className="block text-xs text-[#6b5446]">{fmtDay(a.date, { day: "numeric", month: "short" })} {a.time}</span></span>
                  <button className={outline} disabled={busy} onClick={() => confirm(`Received ${inr(a.total)} from ${a.name} by ${method}?`) && act({ action: "confirm", id: a.id, method })}>Confirm payment</button>
                </div>
              ))}
            </section>
          </div>
        </>
      )}
    </DashboardShell>
  );
}

/** "4:00 PM" → "16:00" */
function clock24(t: string): string {
  const [hm, ap] = t.split(" ");
  const [h, m] = hm.split(":").map(Number);
  return `${String((h % 12) + (ap === "PM" ? 12 : 0)).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}
