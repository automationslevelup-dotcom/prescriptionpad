"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  type Appointment, type BCoupon, type BProfile, type BService, DAY_NAMES, defaultProfile, fmtDateTime, inr, slugify, toPublic,
} from "@/lib/booking/core";
import { DashboardShell } from "../prescription/DashboardShell";
import { BookingFlow } from "./BookingFlow";
import { SharePanel } from "./SharePanel";
import { Avatar, Label, Notice, api, btnGhost, btnPrimary, errMsg, field } from "./ui";

interface State { draft: BProfile; published: boolean; publishedSlug: string; dirty: boolean; payMode: "cashfree" | "mock" | "off" }
type Tab = "setup" | "share" | "bookings";
type Appt = Omit<Appointment, "token">;
const uid = (p: string) => `${p}_${Math.random().toString(36).slice(2, 9)}`;
const num = (v: string) => (Number.isFinite(Number(v)) ? Number(v) : 0);

/** Resize the chosen photo in the browser so it stays small (≈30 KB). */
async function resizePhoto(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error("Couldn't read that image.")); i.src = url; });
    const side = 480;
    const s = Math.max(side / img.width, side / img.height, 0.01);
    const c = document.createElement("canvas");
    c.width = side; c.height = side;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, side, side);
    ctx.drawImage(img, (side - img.width * s) / 2, (side - img.height * s) / 2, img.width * s, img.height * s);
    return c.toDataURL("image/jpeg", 0.82);
  } finally { URL.revokeObjectURL(url); }
}

function Section({ n, title, summary, open, onToggle, children }: { n: number; title: string; summary?: string; open: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <section className="overflow-hidden rounded-2xl border border-[#e4d2b4] bg-white">
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex w-full items-center gap-3 px-4 py-3.5 text-left">
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#8b2222] text-[13px] font-bold text-white">{n}</span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">{title}</span>
          {!open && summary && <span className="block truncate text-[12.5px] text-[#3b1d12]/60">{summary}</span>}
        </span>
        <span aria-hidden className={`text-[#3b1d12]/50 transition ${open ? "rotate-180" : ""}`}>▾</span>
      </button>
      {open && <div className="space-y-4 border-t border-[#f0e3c9] px-4 pb-5 pt-4">{children}</div>}
    </section>
  );
}

export function BookingSetup() {
  const [st, setSt] = useState<State | null>(null);
  const [p, setP] = useState<BProfile>(defaultProfile());
  const [tab, setTab] = useState<Tab>("setup");
  const [open, setOpen] = useState<string>("profile");
  const [save, setSave] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [slugTouched, setSlugTouched] = useState(false);
  const [origin, setOrigin] = useState("");
  const [newBlock, setNewBlock] = useState("");
  const loaded = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(p);
  latest.current = p;

  useEffect(() => {
    setOrigin(window.location.origin);
    api<State>("/api/booking/profile")
      .then((s) => {
        setSt(s); setP(s.draft); setSlugTouched(Boolean(s.draft.slug));
        loaded.current = true;
        // first-time visitors get a guided start; returning users land on a collapsed overview
        if (s.published) setOpen("");
      })
      .catch((e) => setErr(errMsg(e)));
  }, []);

  const flush = useCallback(async () => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    setSave("saving");
    try {
      const s = await api<State>("/api/booking/profile", { method: "PUT", body: JSON.stringify(latest.current) });
      setSt(s); setSave("saved");
      return true;
    } catch (e) { setSave("error"); setErr(errMsg(e)); return false; }
  }, []);

  const edit = useCallback((patch: Partial<BProfile>) => {
    setP((cur) => ({ ...cur, ...patch }));
    if (!loaded.current) return;
    setSave("saving");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), 900);
  }, [flush]);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const preview = useMemo(() => toPublic({ ...p, slug: p.slug || "preview" }), [p]);
  const link = origin && st ? `${origin}/book/${st.publishedSlug}` : "";

  async function publish() {
    setBusy(true); setErr("");
    try {
      const s = await api<State>("/api/booking/profile", { method: "POST", body: JSON.stringify({ action: "publish", profile: latest.current }) });
      setSt(s); setP(s.draft); setSave("saved"); setTab("share");
    } catch (e) { setErr(errMsg(e)); }
    finally { setBusy(false); }
  }
  async function unpublish() {
    if (!window.confirm("Take your booking page offline? Existing bookings stay valid.")) return;
    setBusy(true);
    try { setSt(await api<State>("/api/booking/profile", { method: "POST", body: JSON.stringify({ action: "unpublish" }) })); }
    catch (e) { setErr(errMsg(e)); }
    finally { setBusy(false); }
  }

  const toggle = (k: string) => setOpen((o) => (o === k ? "" : k));
  const setService = (id: string, patch: Partial<BService>) => edit({ services: p.services.map((s) => (s.id === id ? { ...s, ...patch } : s)) });
  const setCoupon = (id: string, patch: Partial<BCoupon>) => edit({ coupons: p.coupons.map((c) => (c.id === id ? { ...c, ...patch } : c)) });
  const setDay = (i: number, patch: Partial<BProfile["weekly"][number]>) => edit({ weekly: p.weekly.map((w, n) => (n === i ? { ...w, ...patch } : w)) });
  const setRules = (patch: Partial<BProfile["rules"]>) => edit({ rules: { ...p.rules, ...patch } });

  async function onPhoto(file: File | undefined) {
    if (!file) return;
    try { edit({ photo: await resizePhoto(file) }); } catch (e) { setErr(errMsg(e)); }
  }

  const statusText = !st ? "" : save === "saving" ? "Saving…" : save === "error" ? "Not saved" : st.published ? (st.dirty ? "Live · unpublished changes" : "Live") : "Draft";

  return (
    <DashboardShell active="Booking Page">
      <div className="mx-auto max-w-6xl pb-28">
        <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[#a02d2d]">Client Management</p>
        <h1 className="mt-1 font-serif text-3xl text-[#3b1d12]">Booking Page</h1>
        <p className="mt-1 text-[14px] text-[#3b1d12]/70">Set up once, share one link. Clients book and pay without logging in.</p>

        <div role="tablist" aria-label="Booking sections" className="mt-5 inline-flex rounded-xl border border-[#e4d2b4] bg-white p-1">
          {([["setup", "Setup"], ["share", "Share"], ["bookings", "Bookings"]] as [Tab, string][]).map(([k, l]) => (
            <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`rounded-lg px-4 py-2 text-sm font-semibold ${tab === k ? "bg-[#8b2222] text-white" : "text-[#3b1d12]/70"}`}>{l}</button>
          ))}
        </div>

        {err && <div className="mt-4"><Notice tone="error">{err} <button className="ml-2 underline" onClick={() => setErr("")}>dismiss</button></Notice></div>}
        {st?.payMode === "mock" && <div className="mt-4"><Notice>Demo mode: payments are simulated (no real money). Add <code>CASHFREE_APP_ID</code> and <code>CASHFREE_SECRET_KEY</code> and set <code>DEMO_MODE=false</code> to accept real UPI/card payments.</Notice></div>}
        {st?.payMode === "off" && <div className="mt-4"><Notice tone="error">Online payments aren&apos;t configured. Add <code>CASHFREE_APP_ID</code> and <code>CASHFREE_SECRET_KEY</code> in your server settings before publishing paid services.</Notice></div>}

        {!st && !err && <p className="mt-10 text-center text-sm text-[#3b1d12]/60">Loading…</p>}

        {st && tab === "setup" && (
          <div className="mt-5 grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
            <div className="space-y-3">
              {/* 1 profile */}
              <Section n={1} title="You" summary={p.name || "Photo, name, bio"} open={open === "profile"} onToggle={() => toggle("profile")}>
                <div className="flex items-center gap-4">
                  <Avatar src={p.photo} name={p.name || "You"} size={76} />
                  <div className="space-y-2">
                    <label className={`${btnGhost} cursor-pointer`}>
                      {p.photo ? "Change photo" : "Add photo"}
                      <input type="file" accept="image/*" className="sr-only" onChange={(e) => void onPhoto(e.target.files?.[0])} />
                    </label>
                    {p.photo && <button className="block text-xs text-red-700 underline" onClick={() => edit({ photo: "" })}>Remove</button>}
                  </div>
                </div>
                <label className="block"><Label>Name</Label>
                  <input className={field} value={p.name} maxLength={60} placeholder="Pt. Ramesh Sharma"
                    onChange={(e) => edit({ name: e.target.value, ...(slugTouched ? {} : { slug: slugify(e.target.value) }) })} /></label>
                <label className="block"><Label hint="(2–3 lines is plenty)">Bio</Label>
                  <textarea className={field} rows={3} maxLength={600} value={p.bio} onChange={(e) => edit({ bio: e.target.value })} placeholder="25 years of experience in Vedic astrology, Kundli, Vastu…" /></label>
                <label className="block"><Label>Your link</Label>
                  <div className="flex items-center rounded-xl border border-[#e4d2b4] bg-white focus-within:border-[#8b2222]">
                    <span className="select-none pl-3.5 text-[13px] text-[#3b1d12]/50">{origin.replace(/^https?:\/\//, "")}/book/</span>
                    <input className="min-w-0 flex-1 rounded-xl bg-transparent px-1 py-3 text-[15px] outline-none" value={p.slug} maxLength={40} placeholder="your-name"
                      onChange={(e) => { setSlugTouched(true); edit({ slug: slugify(e.target.value) }); }} />
                  </div></label>
                <label className="block"><Label hint="(shown to clients after booking)">WhatsApp number</Label>
                  <input className={field} type="tel" inputMode="numeric" value={p.whatsapp} onChange={(e) => edit({ whatsapp: e.target.value.replace(/\D/g, "").slice(-12) })} placeholder="10-digit number" /></label>
              </Section>

              {/* 2 services */}
              <Section n={2} title="Services" summary={p.services.map((s) => `${s.name} ${inr(s.price)}`).join(" · ")} open={open === "services"} onToggle={() => toggle("services")}>
                {p.services.map((s) => (
                  <div key={s.id} className="space-y-3 rounded-xl border border-[#efe1c4] bg-[#fffaf0] p-3.5">
                    <input className={field} value={s.name} maxLength={60} placeholder="Service name (e.g. Kundli Reading)" aria-label="Service name" onChange={(e) => setService(s.id, { name: e.target.value })} />
                    <div className="grid grid-cols-2 gap-3">
                      <label className="block"><Label>Price (₹)</Label>
                        <input className={field} type="number" inputMode="numeric" min={0} value={s.price} onChange={(e) => setService(s.id, { price: num(e.target.value) })} /></label>
                      <label className="block"><Label>Duration</Label>
                        <select className={field} value={s.durationMin} onChange={(e) => setService(s.id, { durationMin: num(e.target.value) })}>
                          {[15, 30, 45, 60, 75, 90, 120, 150, 180].map((m) => <option key={m} value={m}>{m} min</option>)}
                        </select></label>
                    </div>
                    <input className={field} value={s.description} maxLength={200} placeholder="One line about it (optional)" aria-label="Description" onChange={(e) => setService(s.id, { description: e.target.value })} />
                    {p.services.length > 1 && <button className="text-xs font-semibold text-red-700 underline" onClick={() => edit({ services: p.services.filter((x) => x.id !== s.id) })}>Remove service</button>}
                  </div>
                ))}
                {p.services.length < 12 && <button className={btnGhost} onClick={() => edit({ services: [...p.services, { id: uid("svc"), name: "", description: "", price: 500, durationMin: 30 }] })}>+ Add service</button>}
              </Section>

              {/* 3 availability */}
              <Section n={3} title="Available slots" summary={p.weekly.map((w, i) => (w.enabled ? DAY_NAMES[i].slice(0, 3) : "")).filter(Boolean).join(", ") || "No days on"} open={open === "slots"} onToggle={() => toggle("slots")}>
                <div className="space-y-2">
                  {p.weekly.map((w, i) => (
                    <div key={i} className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-[#efe1c4] px-3 py-2.5">
                      <label className="flex min-w-[112px] items-center gap-2 text-[14px] font-semibold">
                        <input type="checkbox" className="h-4 w-4 accent-[#8b2222]" checked={w.enabled} onChange={(e) => setDay(i, { enabled: e.target.checked })} />{DAY_NAMES[i]}
                      </label>
                      {w.enabled ? (
                        <div className="flex items-center gap-2">
                          <input aria-label={`${DAY_NAMES[i]} start`} type="time" step={900} className={`${field} !w-auto !px-2.5 !py-2`} value={w.start} onChange={(e) => setDay(i, { start: e.target.value })} />
                          <span className="text-sm text-[#3b1d12]/50">to</span>
                          <input aria-label={`${DAY_NAMES[i]} end`} type="time" step={900} className={`${field} !w-auto !px-2.5 !py-2`} value={w.end} onChange={(e) => setDay(i, { end: e.target.value })} />
                        </div>
                      ) : <span className="text-[13px] text-[#3b1d12]/45">Off</span>}
                    </div>
                  ))}
                </div>
                <button className={btnGhost} onClick={() => { const f = p.weekly.find((w) => w.enabled) ?? p.weekly[1]; edit({ weekly: p.weekly.map((w) => (w.enabled ? { ...w, start: f.start, end: f.end } : w)) }); }}>Use the first day&apos;s hours for all open days</button>
                <div className="grid grid-cols-2 gap-3">
                  <label className="block"><Label>Slot every</Label>
                    <select className={field} value={p.slotStepMin} onChange={(e) => edit({ slotStepMin: num(e.target.value) as 15 | 30 | 60 })}>
                      <option value={15}>15 min</option><option value={30}>30 min</option><option value={60}>1 hour</option></select></label>
                  <label className="block"><Label>Break after each</Label>
                    <select className={field} value={p.bufferMin} onChange={(e) => edit({ bufferMin: num(e.target.value) })}>
                      {[0, 15, 30, 45, 60].map((m) => <option key={m} value={m}>{m ? `${m} min` : "None"}</option>)}</select></label>
                  <label className="block"><Label>Min. notice (hours)</Label>
                    <input className={field} type="number" min={0} max={168} value={p.minNoticeHours} onChange={(e) => edit({ minNoticeHours: num(e.target.value) })} /></label>
                  <label className="block"><Label>Bookable days ahead</Label>
                    <input className={field} type="number" min={1} max={90} value={p.horizonDays} onChange={(e) => edit({ horizonDays: num(e.target.value) })} /></label>
                </div>
                <div>
                  <Label hint="(holidays, travel)">Days off</Label>
                  <div className="flex gap-2">
                    <input type="date" className={field} value={newBlock} onChange={(e) => setNewBlock(e.target.value)} aria-label="Date off" />
                    <button className={`${btnGhost} shrink-0`} disabled={!newBlock || p.blockedDates.includes(newBlock)} onClick={() => { edit({ blockedDates: [...p.blockedDates, newBlock].sort() }); setNewBlock(""); }}>Add</button>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {p.blockedDates.map((d) => (
                      <span key={d} className="inline-flex items-center gap-1.5 rounded-full bg-[#f3e6cb] px-3 py-1 text-[13px]">{d}
                        <button aria-label={`Remove ${d}`} onClick={() => edit({ blockedDates: p.blockedDates.filter((x) => x !== d) })} className="text-[#8b2222]">✕</button></span>
                    ))}
                  </div>
                </div>
                <p className="text-[12.5px] text-[#3b1d12]/55">All times are Indian Standard Time (IST). Already-booked times are removed automatically.</p>
              </Section>

              {/* 4 rules */}
              <Section n={4} title="Reschedule, cancel & refund" summary={`Full refund ≥${p.rules.fullRefundHours}h · ${p.rules.partialPercent}% ≥${p.rules.partialRefundHours}h`} open={open === "rules"} onToggle={() => toggle("rules")}>
                <div className="grid grid-cols-2 gap-3">
                  <label className="block"><Label>Reschedule until (hours before)</Label>
                    <input className={field} type="number" min={0} value={p.rules.rescheduleHours} onChange={(e) => setRules({ rescheduleHours: num(e.target.value) })} /></label>
                  <label className="block"><Label>Max reschedules</Label>
                    <input className={field} type="number" min={0} max={10} value={p.rules.maxReschedules} onChange={(e) => setRules({ maxReschedules: num(e.target.value) })} /></label>
                  <label className="block"><Label>Full refund if cancelled (hours before)</Label>
                    <input className={field} type="number" min={0} value={p.rules.fullRefundHours} onChange={(e) => setRules({ fullRefundHours: num(e.target.value) })} /></label>
                  <label className="block"><Label>Part refund if cancelled (hours before)</Label>
                    <input className={field} type="number" min={0} value={p.rules.partialRefundHours} onChange={(e) => setRules({ partialRefundHours: num(e.target.value) })} /></label>
                  <label className="block"><Label>Part refund %</Label>
                    <input className={field} type="number" min={0} max={100} value={p.rules.partialPercent} onChange={(e) => setRules({ partialPercent: num(e.target.value) })} /></label>
                </div>
                <label className="block"><Label hint="(optional)">Extra note shown to clients</Label>
                  <textarea className={field} rows={2} maxLength={400} value={p.rules.notes} onChange={(e) => setRules({ notes: e.target.value })} placeholder="e.g. Refunds reach your account in 5–7 working days." /></label>
              </Section>

              {/* 5 coupons */}
              <Section n={5} title="Coupon codes" summary={p.coupons.length ? p.coupons.map((c) => c.code).join(", ") : "Optional"} open={open === "coupons"} onToggle={() => toggle("coupons")}>
                {p.coupons.map((c) => (
                  <div key={c.id} className="space-y-3 rounded-xl border border-[#efe1c4] bg-[#fffaf0] p-3.5">
                    <div className="grid grid-cols-[1fr_auto] gap-3">
                      <input className={`${field} uppercase`} value={c.code} maxLength={20} placeholder="CODE" aria-label="Coupon code" onChange={(e) => setCoupon(c.id, { code: e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, "") })} />
                      <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" className="h-4 w-4 accent-[#8b2222]" checked={c.active} onChange={(e) => setCoupon(c.id, { active: e.target.checked })} />Active</label>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <label className="block"><Label>Type</Label>
                        <select className={field} value={c.type} onChange={(e) => setCoupon(c.id, { type: e.target.value as BCoupon["type"] })}><option value="percent">% off</option><option value="flat">₹ off</option></select></label>
                      <label className="block"><Label>{c.type === "percent" ? "Percent" : "Amount (₹)"}</Label>
                        <input className={field} type="number" min={1} value={c.value} onChange={(e) => setCoupon(c.id, { value: num(e.target.value) })} /></label>
                      <label className="block"><Label>Min. order (₹)</Label>
                        <input className={field} type="number" min={0} value={c.minAmount} onChange={(e) => setCoupon(c.id, { minAmount: num(e.target.value) })} /></label>
                      <label className="block"><Label>Max uses</Label>
                        <input className={field} type="number" min={0} value={c.maxUses} placeholder="0 = unlimited" onChange={(e) => setCoupon(c.id, { maxUses: num(e.target.value) })} /></label>
                    </div>
                    <label className="block"><Label hint="(blank = never)">Expires on</Label>
                      <input className={field} type="date" value={c.expires} onChange={(e) => setCoupon(c.id, { expires: e.target.value })} /></label>
                    <button className="text-xs font-semibold text-red-700 underline" onClick={() => edit({ coupons: p.coupons.filter((x) => x.id !== c.id) })}>Delete coupon</button>
                  </div>
                ))}
                <button className={btnGhost} onClick={() => edit({ coupons: [...p.coupons, { id: uid("cpn"), code: "WELCOME10", type: "percent", value: 10, minAmount: 0, expires: "", maxUses: 0, active: true }] })}>+ Add coupon</button>
              </Section>
            </div>

            {/* live preview (desktop) */}
            <aside className="hidden lg:block">
              <div className="sticky top-6">
                <p className="mb-2 text-[12px] font-semibold uppercase tracking-wider text-[#3b1d12]/60">Live preview</p>
                <PhoneFrame><BookingFlow profile={preview} preview /></PhoneFrame>
              </div>
            </aside>
          </div>
        )}

        {st && tab === "share" && (
          <div className="mt-5">
            {st.published && link ? (
              <>
                {st.dirty && <div className="mb-4"><Notice>You have changes that aren&apos;t live yet. Press <b>Publish</b> below to update your page.</Notice></div>}
                <SharePanel url={link} name={p.name} photo={p.photo} services={p.services} />
                <button className="mt-6 text-sm font-semibold text-red-700 underline" onClick={unpublish} disabled={busy}>Take page offline</button>
              </>
            ) : (
              <div className="rounded-2xl border border-dashed border-[#d9c294] bg-white/60 p-8 text-center">
                <p className="font-serif text-xl">Your page isn&apos;t live yet</p>
                <p className="mt-1 text-sm text-[#3b1d12]/65">Press Publish — your link, QR code, WhatsApp message and Instagram card appear here.</p>
                <button className={`${btnPrimary} mx-auto mt-4 max-w-xs`} onClick={publish} disabled={busy}>{busy ? "Publishing…" : "Publish now"}</button>
              </div>
            )}
          </div>
        )}

        {st && tab === "bookings" && <Bookings />}
      </div>

      {/* sticky action bar */}
      {st && tab !== "bookings" && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-[#e4d2b4] bg-[#fffaf0]/95 backdrop-blur lg:left-[264px]">
          <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3 sm:px-8 lg:px-10">
            <p className="min-w-0 flex-1 truncate text-[13px] font-medium text-[#3b1d12]/70" aria-live="polite">{statusText}</p>
            <button className={`${btnGhost} lg:hidden`} onClick={() => setPreviewOpen(true)}>Preview</button>
            <button className={`${btnPrimary} !w-auto`} onClick={async () => { if (await flush()) await publish(); }} disabled={busy || save === "saving"}>
              {busy ? "Publishing…" : st.published ? (st.dirty ? "Publish changes" : "Published ✓") : "Publish"}
            </button>
          </div>
        </div>
      )}

      {previewOpen && (
        <div className="fixed inset-0 z-[120] overflow-y-auto bg-[#faf3e7] lg:hidden" role="dialog" aria-modal="true" aria-label="Preview">
          <div className="sticky top-0 z-10 flex items-center justify-between bg-[#3a1210] px-4 py-3 text-white">
            <span className="text-sm font-semibold">Live preview</span>
            <button onClick={() => setPreviewOpen(false)} className="rounded-lg bg-white/15 px-3 py-1.5 text-sm">Close</button>
          </div>
          <BookingFlow profile={preview} preview />
        </div>
      )}
    </DashboardShell>
  );
}

function PhoneFrame({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto w-[340px] rounded-[2.2rem] border-[10px] border-[#2a1410] bg-[#faf3e7] shadow-2xl">
      <div className="h-[640px] overflow-y-auto overflow-x-hidden rounded-[1.5rem]">{children}</div>
    </div>
  );
}

function Bookings() {
  const [rows, setRows] = useState<Appt[] | null>(null);
  const [err, setErr] = useState("");
  const load = useCallback(() => { api<Appt[]>("/api/booking/appointments").then(setRows).catch((e) => setErr(errMsg(e))); }, []);
  useEffect(load, [load]);

  async function cancel(a: Appt) {
    if (!window.confirm(a.payment.provider === "offline" ? `Cancel ${a.client.name}'s booking?${a.payment.paidAt ? ` Return ${inr(a.total)} to the client yourself.` : ""}` : `Cancel ${a.client.name}'s booking and refund ${inr(a.total)} in full?`)) return;
    try { await api("/api/booking/appointments", { method: "POST", body: JSON.stringify({ id: a.id, action: "cancel" }) }); load(); }
    catch (e) { setErr(errMsg(e)); }
  }

  if (err) return <div className="mt-5"><Notice tone="error">{err}</Notice></div>;
  if (!rows) return <p className="mt-10 text-center text-sm text-[#3b1d12]/60">Loading…</p>;
  const now = Date.now();
  const upcoming = rows.filter((a) => a.status === "confirmed" && Date.parse(a.start) > now).sort((a, b) => (a.start < b.start ? -1 : 1));
  const rest = rows.filter((a) => !upcoming.includes(a));
  if (!rows.length) return <div className="mt-5"><Notice>No bookings yet. They appear here the moment a client pays.</Notice></div>;

  const card = (a: Appt, live: boolean) => (
    <li key={a.id} className="rounded-2xl border border-[#e4d2b4] bg-white p-4 text-[14px]">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-semibold">{fmtDateTime(a.start)}</p>
          <p className="text-[#3b1d12]/70">{a.serviceName} · {inr(a.total)}{a.coupon ? ` (${a.coupon})` : ""}</p>
        </div>
        <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${a.status === "confirmed" ? "bg-emerald-100 text-emerald-800" : a.status === "held" ? "bg-amber-100 text-amber-800" : "bg-red-100 text-red-800"}`}>{a.status === "held" ? "Awaiting payment" : a.status}</span>
      </div>
      <p className="mt-2 font-medium">{a.client.name} · <a className="text-[#8b2222] underline" href={`tel:+91${a.client.phone}`}>{a.client.phone}</a> · <a className="text-[#8b2222] underline" target="_blank" rel="noreferrer" href={`https://wa.me/91${a.client.phone}`}>WhatsApp</a></p>
      {a.client.dob && <p className="text-[13px] text-[#3b1d12]/65">Born {a.client.dob}{a.client.tob ? ` at ${a.client.tob}` : ""}, {a.client.pob}</p>}
      {a.client.note && <p className="mt-1 text-[13px] italic text-[#3b1d12]/65">“{a.client.note}”</p>}
      {a.refund && a.refund.amount > 0 && (
        <p className={`mt-2 rounded-lg p-2 text-[12.5px] ${a.refund.status === "pending" ? "bg-red-50 text-red-800" : "bg-[#fff8e8] text-[#5a3a1c]"}`}>
          Refund {inr(a.refund.amount)} ({a.refund.percent}%): {a.refund.status === "pending" ? "FAILED — please refund from your Cashfree dashboard" : "issued"}
        </p>
      )}
      {live && <button className="mt-3 text-xs font-semibold text-red-700 underline" onClick={() => cancel(a)}>{a.payment.provider === "offline" ? "Cancel booking" : "Cancel & refund in full"}</button>}
    </li>
  );

  return (
    <div className="mt-5 space-y-6">
      <div><h2 className="mb-2 font-serif text-xl">Upcoming ({upcoming.length})</h2>{upcoming.length ? <ul className="space-y-3">{upcoming.map((a) => card(a, true))}</ul> : <Notice>Nothing upcoming.</Notice>}</div>
      {rest.length > 0 && <div><h2 className="mb-2 font-serif text-xl">Past &amp; cancelled</h2><ul className="space-y-3">{rest.map((a) => card(a, false))}</ul></div>}
    </div>
  );
}
