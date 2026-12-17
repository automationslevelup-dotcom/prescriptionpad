"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  type PublicProfile, type Slot, fmtDate, fmtDateTime, generateSlots, inr, rulesSummary, upcomingDates, dateKeyIST,
} from "@/lib/booking/core";
import { Avatar, Label, Notice, api, btnGhost, btnPrimary, errCode, errMsg, field } from "./ui";

type Step = "service" | "slot" | "details" | "pay" | "done";
type DayList = { date: string; slots: Slot[] }[];
interface Order {
  mode: "cashfree" | "mock";
  id: string; orderId: string; amountPaise: number; paymentSessionId: string; cfEnv: "sandbox" | "production"; holdExpiresAt: string;
  prefill: { name: string; contact: string; email: string };
}
type CfResult = { error?: { message?: string }; paymentDetails?: unknown; redirect?: boolean };
type CfInstance = { checkout(o: Record<string, unknown>): Promise<CfResult | undefined> };
declare global { interface Window { Cashfree?: (o: { mode: string }) => CfInstance } }

function loadCashfree(): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  if (window.Cashfree) return Promise.resolve(true);
  return new Promise((resolve) => {
    const s = document.createElement("script");
    s.src = "https://sdk.cashfree.com/js/v3/cashfree.js";
    s.onload = () => resolve(true);
    s.onerror = () => resolve(false);
    document.body.appendChild(s);
  });
}

const STEPS: { key: Step; label: string }[] = [
  { key: "service", label: "Service" },
  { key: "slot", label: "Time" },
  { key: "details", label: "Details" },
  { key: "pay", label: "Pay" },
];

export function BookingFlow({ profile, preview = false }: { profile: PublicProfile; preview?: boolean }) {
  const [step, setStep] = useState<Step>("service");
  const [serviceId, setServiceId] = useState("");
  const [days, setDays] = useState<DayList | null>(null);
  const [date, setDate] = useState("");
  const [start, setStart] = useState("");
  const [f, setF] = useState({ name: "", phone: "", email: "", dob: "", tob: "", pob: "", note: "" });
  const [noTob, setNoTob] = useState(false);
  const [code, setCode] = useState("");
  const [applied, setApplied] = useState<{ code: string; discount: number; total: number } | null>(null);
  const [couponMsg, setCouponMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [order, setOrder] = useState<Order | null>(null);
  const [done, setDone] = useState<{ id: string; token: string } | null>(null);
  const top = useRef<HTMLDivElement>(null);

  const slug = profile.slug;
  const svc = profile.services.find((s) => s.id === serviceId);
  const price = svc?.price ?? 0;
  const total = applied ? applied.total : price;
  const slotsOfDay = days?.find((d) => d.date === date)?.slots ?? [];
  const startLabel = start ? fmtDateTime(start) : "";

  const scrollTop = () => top.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  const go = (s: Step) => { setErr(""); setStep(s); if (!preview) scrollTop(); };

  const loadSlots = useCallback(async (id: string) => {
    setDays(null);
    if (preview) {
      const s = profile.services.find((x) => x.id === id);
      const now = Date.now();
      const list = s ? upcomingDates(now, profile.horizonDays).map((d) => ({ date: d, slots: generateSlots(profile, s, d, now, new Set()) })).filter((d) => d.slots.length) : [];
      setDays(list);
      setDate(list[0]?.date ?? "");
      return;
    }
    try {
      const list = await api<DayList>(`/api/book/${slug}/slots?serviceId=${encodeURIComponent(id)}`);
      setDays(list);
      setDate((cur) => (list.some((d) => d.date === cur) ? cur : list[0]?.date ?? ""));
    } catch (e) { setErr(errMsg(e)); setDays([]); }
  }, [preview, profile, slug]);

  // keep the live preview in sync with edits made in the setup form
  useEffect(() => {
    if (!preview) return;
    if (serviceId && !profile.services.some((s) => s.id === serviceId)) { setServiceId(""); setStep("service"); return; }
    if (serviceId) void loadSlots(serviceId);
  }, [preview, profile, serviceId, loadSlots]);

  function chooseService(id: string) {
    setServiceId(id); setStart(""); setApplied(null); setCode(""); setCouponMsg(null); setOrder(null);
    void loadSlots(id);
    go("slot");
  }

  const detailsOk = f.name.trim().length > 1 && /^\D*([6-9]\d{9}|91[6-9]\d{9}|0[6-9]\d{9})\D*$/.test(f.phone.replace(/[\s-]/g, "")) && f.dob && f.pob.trim().length > 1 && (noTob || f.tob);

  async function applyCoupon() {
    if (preview) { setCouponMsg({ ok: false, text: "Coupons work on the live page." }); return; }
    if (!code.trim()) return;
    setBusy(true); setCouponMsg(null);
    try {
      const q = await api<{ discount: number; total: number; code: string }>(`/api/book/${slug}/quote`, { method: "POST", body: JSON.stringify({ serviceId, coupon: code }) });
      setApplied({ code: q.code, discount: q.discount, total: q.total });
      setCouponMsg({ ok: true, text: `${q.code} applied — you save ${inr(q.discount)}.` });
    } catch (e) { setApplied(null); setCouponMsg({ ok: false, text: errMsg(e) }); }
    finally { setBusy(false); }
  }
  function removeCoupon() { setApplied(null); setCode(""); setCouponMsg(null); }

  async function verify(r: { orderId: string; paymentId: string; signature: string }, id: string) {
    setBusy(true); setErr("");
    try {
      const ok = await api<{ id: string; token: string }>("/api/book/verify", { method: "POST", body: JSON.stringify({ id, ...r }) });
      setDone({ id: ok.id, token: ok.token }); setOrder(null); setStep("done"); scrollTop();
    } catch (e) { setErr(errMsg(e)); }
    finally { setBusy(false); }
  }

  async function pay() {
    if (preview) return;
    setBusy(true); setErr("");
    try {
      let o = order && Date.parse(order.holdExpiresAt) > Date.now() + 15_000 ? order : null;
      if (!o) {
        const r = await api<{ status: "confirmed"; id: string; token: string } | ({ status: "payment_required" } & Order)>(`/api/book/${slug}/checkout`, {
          method: "POST",
          body: JSON.stringify({ serviceId, start, coupon: applied?.code ?? "", ...f, tob: noTob ? "" : f.tob }),
        });
        if (r.status === "confirmed") { setDone({ id: r.id, token: r.token }); setStep("done"); scrollTop(); return; }
        o = r; setOrder(r);
      }
      if (o.mode === "mock") { setMockOpen(true); return; }
      const ok = await loadCashfree();
      if (!ok || !window.Cashfree) throw new Error("Couldn't load the payment window. Check your connection and try again.");
      const cashfree = window.Cashfree({ mode: o.cfEnv });
      const res = await cashfree.checkout({ paymentSessionId: o.paymentSessionId, redirectTarget: "_modal" });
      if (res?.error) {
        setErr(res.error.message || `Payment not completed. Your slot stays reserved until ${new Date(o.holdExpiresAt).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })} — tap Pay to try again.`);
      } else if (res?.paymentDetails) {
        await verify({ orderId: o.orderId, paymentId: "", signature: "" }, o.id);
      } else {
        setErr(`Payment not completed. Your slot stays reserved until ${new Date(o.holdExpiresAt).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })} — tap Pay to try again.`);
      }
    } catch (e) {
      if (errCode(e) === "SLOT_TAKEN") { setErr(errMsg(e)); setOrder(null); setStart(""); void loadSlots(serviceId); setStep("slot"); }
      else setErr(errMsg(e));
    } finally { setBusy(false); }
  }

  const [mockOpen, setMockOpen] = useState(false);
  async function mockPay() {
    if (!order) return;
    setBusy(true);
    try {
      const r = await api<{ paymentId: string; signature: string }>("/api/book/mock-pay", { method: "POST", body: JSON.stringify({ orderId: order.orderId }) });
      setMockOpen(false);
      await verify({ orderId: order.orderId, paymentId: r.paymentId, signature: r.signature }, order.id);
    } catch (e) { setErr(errMsg(e)); setMockOpen(false); }
    finally { setBusy(false); }
  }

  const stepIdx = STEPS.findIndex((s) => s.key === step);
  const manageUrl = useMemo(() => (done && typeof window !== "undefined" ? `${window.location.origin}/book/manage/${done.id}?t=${done.token}` : ""), [done]);

  return (
    <div ref={top} className="mx-auto w-full max-w-md px-4 pb-16 pt-6 text-[#3b1d12]">
      {/* astrologer header */}
      <header className="flex flex-col items-center text-center">
        <Avatar src={profile.photo} name={profile.name || "Astrologer"} size={88} />
        <h1 className="mt-3 font-serif text-[26px] leading-tight">{profile.name || "Your name"}</h1>
        {profile.bio && <p className="mt-2 max-w-sm whitespace-pre-line text-[14px] leading-relaxed text-[#3b1d12]/75">{profile.bio}</p>}
      </header>

      {step !== "done" && (
        <ol className="mt-6 flex items-center justify-between gap-1" aria-label="Progress">
          {STEPS.map((s, i) => (
            <li key={s.key} className="flex flex-1 flex-col items-center gap-1" aria-current={i === stepIdx ? "step" : undefined}>
              <span className={`h-1.5 w-full rounded-full ${i <= stepIdx ? "bg-[#8b2222]" : "bg-[#e4d2b4]"}`} />
              <span className={`text-[11px] font-semibold uppercase tracking-wider ${i === stepIdx ? "text-[#8b2222]" : "text-[#3b1d12]/45"}`}>{s.label}</span>
            </li>
          ))}
        </ol>
      )}

      <div className="mt-5 space-y-4">
        {err && <Notice tone="error">{err}</Notice>}

        {/* 1 — service */}
        {step === "service" && (
          <section aria-labelledby="h-svc" className="space-y-3">
            <h2 id="h-svc" className="font-serif text-xl">Choose a service</h2>
            {profile.services.length === 0 && <Notice>No services yet.</Notice>}
            {profile.services.map((s) => (
              <button key={s.id} onClick={() => chooseService(s.id)} className="w-full rounded-2xl border border-[#e4d2b4] bg-white p-4 text-left shadow-sm transition hover:border-[#8b2222]/50 active:scale-[.99]">
                <span className="flex items-start justify-between gap-3">
                  <span className="font-semibold">{s.name || "Untitled service"}</span>
                  <span className="whitespace-nowrap font-semibold text-[#8b2222]">{s.price ? inr(s.price) : "Free"}</span>
                </span>
                <span className="mt-1 block text-[13px] text-[#3b1d12]/60">{s.durationMin} min{s.description ? ` · ${s.description}` : ""}</span>
              </button>
            ))}
            <details className="rounded-2xl border border-[#e4d2b4] bg-white/60 p-4 text-[13.5px]">
              <summary className="cursor-pointer font-semibold">Reschedule, cancellation &amp; refund policy</summary>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-[#3b1d12]/80">{rulesSummary(profile.rules).map((t) => <li key={t}>{t}</li>)}</ul>
            </details>
          </section>
        )}

        {/* 2 — slot */}
        {step === "slot" && svc && (
          <section aria-labelledby="h-slot" className="space-y-4">
            <h2 id="h-slot" className="font-serif text-xl">Pick a time</h2>
            <p className="text-[13.5px] text-[#3b1d12]/70">{svc.name} · {svc.durationMin} min · {svc.price ? inr(svc.price) : "Free"} · times in IST</p>
            {days === null && <p className="py-8 text-center text-sm text-[#3b1d12]/60">Loading times…</p>}
            {days && days.length === 0 && <Notice>No free times in the next {profile.horizonDays} days. {profile.holidayUntil ? `Bookings resume on ${fmtDate(profile.holidayUntil)}. ` : ""}Please check back soon{profile.whatsapp ? " or message on WhatsApp" : ""}.</Notice>}
            {days && days.length > 0 && (
              <>
                <div role="tablist" aria-label="Date" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
                  {days.map((d) => {
                    const on = d.date === date;
                    const [wd, dm] = fmtDate(d.date).split(", ");
                    return (
                      <button key={d.date} role="tab" aria-selected={on} onClick={() => { setDate(d.date); setStart(""); }}
                        className={`min-w-[74px] shrink-0 rounded-xl border px-3 py-2 text-center transition ${on ? "border-[#8b2222] bg-[#8b2222] text-white" : "border-[#e4d2b4] bg-white"}`}>
                        <span className="block text-[11px] font-semibold uppercase tracking-wider opacity-80">{d.date === dateKeyIST(Date.now()) ? "Today" : wd}</span>
                        <span className="block text-[14px] font-semibold">{dm}</span>
                      </button>
                    );
                  })}
                </div>
                <div className="grid grid-cols-3 gap-2" role="group" aria-label="Times">
                  {slotsOfDay.map((s) => (
                    <button key={s.start} onClick={() => setStart(s.start)} aria-pressed={start === s.start}
                      className={`rounded-xl border px-2 py-3 text-[14px] font-semibold transition ${start === s.start ? "border-[#8b2222] bg-[#8b2222] text-white" : "border-[#e4d2b4] bg-white hover:border-[#8b2222]/50"}`}>
                      {s.label}
                    </button>
                  ))}
                </div>
              </>
            )}
            <div className="flex gap-2">
              <button className={btnGhost} onClick={() => go("service")}>Back</button>
              <button className={btnPrimary} disabled={!start} onClick={() => go("details")}>Continue</button>
            </div>
          </section>
        )}

        {/* 3 — details */}
        {step === "details" && svc && (
          <section aria-labelledby="h-det" className="space-y-4">
            <h2 id="h-det" className="font-serif text-xl">Your details</h2>
            <Notice>{svc.name} · {startLabel}</Notice>
            <form className="space-y-3.5" onSubmit={(e) => { e.preventDefault(); if (detailsOk) go("pay"); }}>
              <label className="block"><Label>Full name</Label>
                <input className={field} autoComplete="name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Your name" /></label>
              <label className="block"><Label>Mobile number</Label>
                <input className={field} type="tel" inputMode="numeric" autoComplete="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder="10-digit WhatsApp number" /></label>
              <label className="block"><Label hint="(optional)">Email</Label>
                <input className={field} type="email" autoComplete="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} placeholder="for the receipt" /></label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block"><Label>Date of birth</Label>
                  <input className={field} type="date" max={dateKeyIST(Date.now())} value={f.dob} onChange={(e) => setF({ ...f, dob: e.target.value })} /></label>
                <label className="block"><Label>Time of birth</Label>
                  <input className={`${field} disabled:opacity-40`} type="time" disabled={noTob} value={noTob ? "" : f.tob} onChange={(e) => setF({ ...f, tob: e.target.value })} /></label>
              </div>
              <label className="flex items-center gap-2 text-[13.5px]"><input type="checkbox" className="h-4 w-4 accent-[#8b2222]" checked={noTob} onChange={(e) => setNoTob(e.target.checked)} />I don&apos;t know my birth time</label>
              <label className="block"><Label>Place of birth</Label>
                <input className={field} value={f.pob} onChange={(e) => setF({ ...f, pob: e.target.value })} placeholder="City, State" /></label>
              <label className="block"><Label hint="(optional)">What would you like to ask?</Label>
                <textarea className={field} rows={2} maxLength={300} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></label>
              <div className="flex gap-2 pt-1">
                <button type="button" className={btnGhost} onClick={() => go("slot")}>Back</button>
                <button type="submit" className={btnPrimary} disabled={!detailsOk}>Continue</button>
              </div>
            </form>
          </section>
        )}

        {/* 4 — review, coupon, pay */}
        {step === "pay" && svc && (
          <section aria-labelledby="h-pay" className="space-y-4">
            <h2 id="h-pay" className="font-serif text-xl">Review &amp; pay</h2>
            <div className="space-y-1.5 rounded-2xl border border-[#e4d2b4] bg-white p-4 text-[14px]">
              <Row k="Service" v={`${svc.name} (${svc.durationMin} min)`} />
              <Row k="When" v={startLabel} />
              <Row k="Name" v={f.name} />
              <Row k="Mobile" v={f.phone} />
              <Row k="Birth" v={`${f.dob}${noTob || !f.tob ? "" : ` · ${f.tob}`} · ${f.pob}`} />
            </div>

            <div>
              <Label>Coupon code</Label>
              {applied ? (
                <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-sm text-emerald-900">
                  <span><b>{applied.code}</b> applied</span>
                  {!order && <button onClick={removeCoupon} className="text-xs font-semibold underline">Remove</button>}
                </div>
              ) : (
                <div className="flex gap-2">
                  <input className={`${field} uppercase`} value={code} onChange={(e) => setCode(e.target.value)} placeholder="Have a code?" autoCapitalize="characters" disabled={!!order} />
                  <button className={`${btnGhost} shrink-0`} disabled={busy || !code.trim() || !!order} onClick={applyCoupon}>Apply</button>
                </div>
              )}
              {couponMsg && <p className={`mt-1.5 text-[13px] ${couponMsg.ok ? "text-emerald-800" : "text-red-700"}`}>{couponMsg.text}</p>}
            </div>

            <div className="space-y-1.5 rounded-2xl bg-[#3a1210] p-4 text-[#f6e9dc]">
              <Row dark k="Price" v={inr(price)} />
              {applied && <Row dark k={`Coupon ${applied.code}`} v={`− ${inr(applied.discount)}`} />}
              <div className="flex items-baseline justify-between border-t border-white/15 pt-2 text-lg font-semibold text-white"><span>Total</span><span>{total ? inr(total) : "Free"}</span></div>
            </div>

            <details className="rounded-2xl border border-[#e4d2b4] bg-white/60 p-3.5 text-[13px]">
              <summary className="cursor-pointer font-semibold">Cancellation &amp; refund policy</summary>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-[#3b1d12]/80">{rulesSummary(profile.rules).map((t) => <li key={t}>{t}</li>)}</ul>
            </details>

            {preview && <Notice>Preview — payment is switched off here. It works on your live link.</Notice>}
            {order && <Notice>Slot reserved for you until {new Date(order.holdExpiresAt).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}.</Notice>}
            <div className="flex gap-2">
              {!order && <button className={btnGhost} onClick={() => go("details")}>Back</button>}
              <button className={btnPrimary} disabled={busy || preview} onClick={pay}>
                {busy ? "Please wait…" : total ? `Pay ${inr(total)} (UPI / Card)` : "Confirm free booking"}
              </button>
            </div>
            <p className="text-center text-[12px] text-[#3b1d12]/55">Your slot is confirmed only after the payment succeeds.</p>
          </section>
        )}

        {/* done */}
        {step === "done" && done && svc && (
          <section className="space-y-4 text-center" aria-live="polite">
            <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-emerald-100 text-3xl text-emerald-700">✓</div>
            <h2 className="font-serif text-2xl">Booking confirmed</h2>
            <p className="text-[14px] text-[#3b1d12]/75">{svc.name} with {profile.name}</p>
            <p className="rounded-2xl border border-[#e4d2b4] bg-white p-4 text-[15px] font-semibold">{startLabel}</p>
            <Notice tone="ok">Save the link below — you&apos;ll need it to reschedule or cancel. No login required.</Notice>
            <a href={manageUrl} className={btnPrimary}>Reschedule or cancel</a>
            <button className={btnGhost + " w-full"} onClick={() => navigator.clipboard?.writeText(manageUrl).catch(() => {})}>Copy my booking link</button>
            {profile.whatsapp && <a className={btnGhost + " w-full"} href={`https://wa.me/91${profile.whatsapp.slice(-10)}`}>Message on WhatsApp</a>}
          </section>
        )}
      </div>

      {mockOpen && (
        <div className="fixed inset-0 z-50 grid place-items-end bg-black/50 p-4 sm:place-items-center" role="dialog" aria-modal="true" aria-label="Demo payment">
          <div className="w-full max-w-sm space-y-3 rounded-2xl bg-white p-5">
            <p className="text-xs font-bold uppercase tracking-widest text-[#8b2222]">Demo payment</p>
            <p className="text-sm text-[#3b1d12]/80">No real money moves in demo mode. This stands in for the UPI / card window.</p>
            <button className={btnPrimary} disabled={busy} onClick={mockPay}>{busy ? "Processing…" : `Pay ${inr(total)} (demo)`}</button>
            <button className={`${btnGhost} w-full`} onClick={() => setMockOpen(false)}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}

function Row({ k, v, dark }: { k: string; v: string; dark?: boolean }) {
  return <div className="flex justify-between gap-4"><span className={dark ? "text-[#f6e9dc]/75" : "text-[#3b1d12]/60"}>{k}</span><span className="text-right font-medium">{v}</span></div>;
}
