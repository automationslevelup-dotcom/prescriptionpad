"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { inr } from "@/lib/booking/core";
import { upcomingBirthdays, type HubClient } from "@/lib/clientHub";
import { api, errMsg } from "../booking/ui";
import { DashboardShell, PAD } from "./DashboardShell";
import { card, outline, gold, input, fmtDay } from "./hubUi";

type Data = { clients: HubClient[]; today: string; myWhatsapp: string };

const kundliHref = (c: HubClient) => {
  const q = new URLSearchParams({ mode: "kundali", name: c.name });
  for (const k of ["gender", "dob", "tob", "place"] as const) if (c[k]) q.set(k, c[k]);
  return `${PAD}?${q}`;
};
const time12 = (t: string) => {
  if (!t) return "—";
  const [h, m] = t.split(":").map(Number);
  return `${String(h % 12 || 12).padStart(2, "0")}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};

export function ClientHub() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [sel, setSel] = useState("");
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState("");

  const load = useCallback(() => api<Data>("/api/client-hub").then((d) => { setData(d); setError(""); }).catch((e) => setError(errMsg(e))), []);
  useEffect(() => {
    load();
    window.addEventListener("focus", load);
    const t = setInterval(load, 60_000);
    return () => { window.removeEventListener("focus", load); clearInterval(t); };
  }, [load]);

  const clients = data?.clients ?? [];
  const term = q.trim().toLowerCase();
  const list = clients.filter((c) => !term || `${c.name} ${c.phone}`.toLowerCase().includes(term));
  const current = list.find((c) => c.key === sel) ?? list[0];
  const birthdays = data ? upcomingBirthdays(clients, data.today) : [];

  const whatsappList = () => {
    const lines = list.map((c, i) => `${i + 1}. ${c.name} - ${c.phone || "no number"}`);
    const own = data?.myWhatsapp ? (data.myWhatsapp.length === 10 ? `91${data.myWhatsapp}` : data.myWhatsapp) : "";
    window.open(`https://wa.me/${own}?text=${encodeURIComponent(`My clients (${list.length})\n${lines.join("\n")}`.slice(0, 3500))}`, "_blank", "noopener");
  };

  const save = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    setBusy(true); setFormError("");
    try {
      await api("/api/client-hub", { method: "POST", body: JSON.stringify(Object.fromEntries(new FormData(form))) });
      form.reset(); setAdding(false); await load();
    } catch (err) { setFormError(errMsg(err)); }
    setBusy(false);
  };

  return (
    <DashboardShell active="Clients">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-serif text-4xl font-bold">Clients</h1>
          <p className="mt-1 text-sm text-[#6b5446]">{data ? `${clients.length} client${clients.length === 1 ? "" : "s"}` : "Loading…"}</p>
        </div>
        <div className="flex gap-2">
          <button className={outline} onClick={whatsappList} disabled={!list.length}>WhatsApp your list</button>
          <button className={gold} onClick={() => setAdding((v) => !v)} aria-expanded={adding}>Add client</button>
        </div>
      </div>
      {error && <p role="alert" className="mt-4 rounded-xl bg-[#fef4f1] p-4 text-sm text-[#8b2222]">{error} <button className="underline" onClick={load}>Retry</button></p>}

      {adding && (
        <form onSubmit={save} className={`${card} mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4`}>
          <input className={input} name="name" placeholder="Name" aria-label="Name" required />
          <input className={input} name="mobile" placeholder="Mobile" aria-label="Mobile" inputMode="tel" required />
          <select className={input} name="gender" aria-label="Gender"><option value="">Gender</option><option value="पुरुष">Male</option><option value="स्त्री">Female</option><option value="अन्य">Other</option></select>
          <select className={input} name="source" aria-label="Source"><option value="walkin">Walk-in</option><option value="phone">Call-in</option><option value="referral">Referral</option></select>
          <label className="text-xs">Date of birth<input className={input} type="date" name="dob" max={data?.today} /></label>
          <label className="text-xs">Time of birth<input className={input} type="time" name="tob" /></label>
          <label className="text-xs">Place of birth<input className={input} name="place" /></label>
          <button className={`${gold} self-end`} disabled={busy}>{busy ? "Saving…" : "Save client"}</button>
          {formError && <p role="alert" className="text-sm text-[#8b2222] sm:col-span-2">{formError}</p>}
        </form>
      )}

      <div className="mt-5 grid items-start gap-4 xl:grid-cols-[1fr_300px]">
        <section className={`${card} min-w-0`}>
          <label className="text-sm">Search clients<input className={`${input} mt-2`} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name or phone" /></label>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead><tr className="border-b border-[#f0e4d0]">{["Client", "Source", "Sessions", "Total spend", "Chart"].map((h) => <th key={h} className="px-2 py-2 font-medium">{h}</th>)}</tr></thead>
              <tbody>
                {list.map((c) => (
                  <tr key={c.key} onClick={() => setSel(c.key)} className={`cursor-pointer border-b border-[#f6eddc] ${current?.key === c.key ? "bg-[#fdf6e6]" : ""}`}>
                    <td className="px-2 py-3"><button className="text-left font-bold" onClick={() => setSel(c.key)}>{c.name}</button><span className="block text-xs text-[#6b5446]">{c.phone}</span></td>
                    <td className="px-2 py-3">{c.source}</td>
                    <td className="px-2 py-3">{c.sessions}</td>
                    <td className="px-2 py-3">{inr(c.spend)}</td>
                    <td className="px-2 py-3"><a className={`${outline} inline-block whitespace-nowrap`} href={kundliHref(c)}>Open Kundli</a></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {data && !list.length && <p className="py-4 text-sm text-[#6b5446]">{clients.length ? "No client matches." : "No clients yet. Bookings from your link appear here automatically."}</p>}
          </div>
        </section>

        <div className="space-y-4">
          {current && (
            <>
              <section className={card}>
                <h2 className="font-serif text-lg font-bold">{current.name}</h2>
                {[["Date of birth", current.dob ? fmtDay(current.dob, { day: "2-digit", month: "2-digit", year: "numeric" }) : "—"], ["Time", time12(current.tob)], ["Place", current.place || "—"]].map(([k, v]) => (
                  <p key={k} className="flex justify-between gap-3 border-t border-[#f6eddc] py-2.5 text-sm first-of-type:mt-3"><span>{k}</span><span>{v}</span></p>
                ))}
                <a className={`${gold} block text-center`} href={kundliHref(current)}>Open Kundli</a>
                <div className="mt-3 flex justify-center gap-4 text-xs font-semibold text-[#8b2222]">
                  {current.phone && <a target="_blank" rel="noreferrer" href={`https://wa.me/91${current.phone.replace(/\D/g, "").slice(-10)}`}>WhatsApp</a>}
                  {current.hasRecord && <a href={`${PAD}/clients/profile?key=${encodeURIComponent(current.key)}`}>Full profile</a>}
                </div>
              </section>
              <section className={card}>
                <h2 className="font-serif text-lg font-bold">Session history</h2>
                {!current.history.length && <p className="mt-2 text-sm text-[#6b5446]">No sessions yet.</p>}
                {current.history.slice(0, 8).map((h, i) => (
                  <p key={i} className="flex justify-between gap-3 border-t border-[#f6eddc] py-2.5 text-sm first-of-type:mt-3"><span>{h.label}{data && h.date > data.today ? " (upcoming)" : ""}</span><span className="whitespace-nowrap">{fmtDay(h.date, { day: "numeric", month: "short" })}</span></p>
                ))}
              </section>
            </>
          )}
          <section className={card}>
            <h2 className="font-serif text-lg font-bold">Upcoming birthdays</h2>
            {!birthdays.length && <p className="mt-2 text-sm text-[#6b5446]">None in the next 30 days.</p>}
            {birthdays.slice(0, 6).map((b) => (
              <p key={b.key} className="flex justify-between border-t border-[#f6eddc] py-2.5 text-sm first-of-type:mt-3"><button onClick={() => { setQ(""); setSel(b.key); }}>{b.name}</button><span>{b.days === 0 ? "Today" : fmtDay(b.date, { day: "numeric", month: "short" })}</span></p>
            ))}
          </section>
        </div>
      </div>
    </DashboardShell>
  );
}
