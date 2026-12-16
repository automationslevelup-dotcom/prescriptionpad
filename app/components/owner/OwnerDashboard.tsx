"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { FEATURES, PRESETS, ALL_FEATURES } from "@/lib/features";

type Payment = { id: string; amount: number; at: string; mode: string; ref: string };
type Row = {
  id: string; name: string; phone: string; plan: "monthly" | "yearly" | "custom"; amount: number; paid: number; due: number;
  payState: "unpaid" | "partial" | "paid"; status: "invited" | "active" | "suspended"; slug?: string; username?: string;
  createdAt: string; onboardedAt?: string; expiresAt?: string; lastSeenAt?: string; note: string; payments: Payment[]; features?: string[];
};
type Stats = { total: number; onboarded: number; active: number; suspended: number; waitingPayment: number; paidNotJoined: number; collected: number; pending: number; expiringSoon: number; expired: number };

const inr = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");
const dmy = (iso?: string) => (iso ? new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "—");
const PRICE = { monthly: 749, yearly: 4999 } as const;

function badge(r: Row, now: number) {
  if (r.status === "suspended") return { t: "Suspended", c: "bg-slate-200 text-slate-700" };
  if (r.slug) {
    if (r.expiresAt && Date.parse(r.expiresAt) <= now) return { t: "Expired", c: "bg-red-100 text-red-800" };
    if (r.due > 0) return { t: "Active · due", c: "bg-amber-100 text-amber-900" };
    return { t: "Active", c: "bg-emerald-100 text-emerald-800" };
  }
  if (r.payState === "paid") return { t: "Paid · account baaki", c: "bg-sky-100 text-sky-800" };
  if (r.payState === "partial") return { t: "Partial payment", c: "bg-amber-100 text-amber-900" };
  return { t: "Payment baaki", c: "bg-red-100 text-red-800" };
}

export function OwnerDashboard({ rootHost }: { rootHost: string }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"all" | "due" | "unjoined" | "active">("all");
  const [msg, setMsg] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const now = Date.now();
  const host = rootHost || (typeof window !== "undefined" ? window.location.host : "");

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/owner/tenants", { cache: "no-store" });
      if (r.status === 401) { window.location.replace("/owner/login"); return; }
      const d = await r.json();
      setRows(d.items); setStats(d.stats); setErr("");
    } catch { setErr("Load nahi ho paya. Internet check karein."); } finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const flash = (m: string) => { setMsg(m); setTimeout(() => setMsg(""), 2500); };
  const joinLink = (r: Row) => `${window.location.origin}/join/${r.id}`;
  const siteLink = (r: Row) => `${window.location.protocol}//${r.slug}.${host}`;
  const copy = async (text: string, label: string) => { try { await navigator.clipboard.writeText(text); flash(label + " copy ho gaya"); } catch { window.prompt("Copy karein:", text); } };
  const wa = (r: Row) => {
    const digits = r.phone.replace(/\D/g, "").slice(-10);
    const text = r.slug
      ? `Namaste ${r.name} ji 🙏\nAapka Prescription Pad ready hai:\n${siteLink(r)}\nUsername: ${r.username}`
      : `Namaste ${r.name} ji 🙏\nPayment mil gayi, dhanyavad! ✅\nAapna account yahan banayein (2 minute):\n${joinLink(r)}`;
    window.open(`https://wa.me/${digits.length === 10 ? "91" + digits : digits}?text=${encodeURIComponent(text)}`, "_blank");
  };
  const act = async (id: string, body: Record<string, unknown>, ok: string) => {
    const r = await fetch(`/api/owner/tenants/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { flash(d.error || "Nahi ho paya"); return false; }
    flash(ok); await load(); return true;
  };

  const shown = useMemo(() => rows.filter((r) => {
    const t = q.trim().toLowerCase();
    if (t && !`${r.name} ${r.phone} ${r.slug ?? ""}`.toLowerCase().includes(t)) return false;
    if (filter === "due") return r.due > 0;
    if (filter === "unjoined") return !r.slug;
    if (filter === "active") return r.status === "active";
    return true;
  }), [rows, q, filter]);

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[.22em] text-[#a02d2d]">Owner</p>
          <h1 className="font-serif text-3xl font-bold">Astrologers</h1>
        </div>
        <button onClick={async () => { await fetch("/api/owner/logout", { method: "POST" }); window.location.replace("/owner/login"); }} className="rounded-xl border border-[#e4d3b8] bg-white px-4 py-2 text-sm font-semibold">Sign out</button>
      </header>

      {stats && (
        <section className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat label="Onboarded" value={`${stats.onboarded}`} sub={`${stats.total} total invites`} />
          <Stat label="Payment mili" value={inr(stats.collected)} />
          <Stat label="Payment baaki" value={inr(stats.pending)} tone={stats.pending > 0 ? "warn" : undefined} sub={`${stats.waitingPayment} astrologer`} />
          <Stat label="Paid, account baaki" value={`${stats.paidNotJoined}`} sub="link bhej do" tone={stats.paidNotJoined > 0 ? "info" : undefined} />
          <Stat label="Active" value={`${stats.active}`} />
          <Stat label="7 din me expire" value={`${stats.expiringSoon}`} tone={stats.expiringSoon > 0 ? "warn" : undefined} />
          <Stat label="Expired" value={`${stats.expired}`} tone={stats.expired > 0 ? "bad" : undefined} />
          <Stat label="Suspended" value={`${stats.suspended}`} />
        </section>
      )}

      <AddForm onDone={async (m) => { flash(m); await load(); }} />

      <section className="mt-8">
        <div className="flex flex-wrap items-center gap-3">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Naam, phone ya link search karein" className="min-w-[220px] flex-1 rounded-xl border border-[#e4d3b8] bg-white px-4 py-2.5 text-sm outline-none focus:border-[#a02d2d]" />
          <div className="flex gap-1 rounded-xl bg-white p-1 text-sm font-semibold shadow-sm">
            {([["all", "Sab"], ["due", "Baaki"], ["unjoined", "Account baaki"], ["active", "Active"]] as const).map(([k, l]) => (
              <button key={k} onClick={() => setFilter(k)} className={`rounded-lg px-3 py-1.5 ${filter === k ? "bg-[#8d2525] text-white" : "text-[#6b4a3a]"}`}>{l}</button>
            ))}
          </div>
        </div>
        {err && <p className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{err}</p>}
        {loading ? <p className="mt-6 text-sm text-[#8a6a58]">Loading…</p> : shown.length === 0 ? (
          <p className="mt-6 rounded-2xl bg-white p-8 text-center text-sm text-[#8a6a58]">{rows.length ? "Koi match nahi mila." : "Abhi koi astrologer nahi. Upar se pehla add karein."}</p>
        ) : (
          <ul className="mt-4 space-y-3">
            {shown.map((r) => {
              const b = badge(r, now); const isOpen = open === r.id;
              return (
                <li key={r.id} className="rounded-2xl bg-white p-4 shadow-sm sm:p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-lg font-bold">{r.name}</h3>
                        <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${b.c}`}>{b.t}</span>
                      </div>
                      <p className="mt-0.5 text-sm text-[#8a6a58]">{r.phone || "phone nahi"} · {r.plan === "yearly" ? "Yearly" : r.plan === "monthly" ? "Monthly" : "Custom"}{r.slug ? ` · ${r.slug}.${host}` : ""}</p>
                    </div>
                    <div className="text-right text-sm">
                      <p><b>{inr(r.paid)}</b> / {inr(r.amount)}</p>
                      {r.due > 0 ? <p className="font-bold text-red-700">{inr(r.due)} baaki</p> : <p className="text-emerald-700">Poora paid</p>}
                      {r.slug && <p className="text-xs text-[#8a6a58]">Expiry {dmy(r.expiresAt)}</p>}
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2 text-sm font-semibold">
                    {!r.slug && r.payState === "paid" && <Btn primary onClick={() => wa(r)}>WhatsApp: join link bhejo</Btn>}
                    {!r.slug && r.payState === "paid" && <Btn onClick={() => copy(joinLink(r), "Join link")}>Join link copy</Btn>}
                    {r.slug && <Btn onClick={() => window.open(siteLink(r) + "/rx-login", "_blank")}>Site kholo</Btn>}
                    {r.slug && <Btn onClick={() => wa(r)}>WhatsApp</Btn>}
                    <Btn onClick={() => setOpen(isOpen ? null : r.id)}>{isOpen ? "Band karein" : "Payment / manage"}</Btn>
                  </div>
                  {isOpen && <Manage r={r} act={act} onDelete={async () => {
                    let url = `/api/owner/tenants/${r.id}`;
                    if (r.slug) {
                      const typed = prompt(`⚠ ${r.name} ka account aur uska SARA data (prescriptions, clients, letterhead) hamesha ke liye delete ho jayega. Wapas nahi aayega.\n\nConfirm karne ke liye astrologer ka poora naam likhein:`);
                      if (typed === null) return;
                      url += `?confirm=${encodeURIComponent(typed)}`;
                    } else if (!confirm(`${r.name} ka invite delete karein?`)) return;
                    const x = await fetch(url, { method: "DELETE" }); const d = await x.json().catch(() => ({})); flash(x.ok ? "Delete ho gaya" : d.error || "Nahi hua"); await load();
                  }} />}
                </li>
              );
            })}
          </ul>
        )}
      </section>
      {msg && <div className="fixed bottom-5 left-1/2 -translate-x-1/2 rounded-full bg-[#3a1210] px-5 py-2.5 text-sm font-semibold text-white shadow-lg">{msg}</div>}
    </div>
  );
}

function Features({ r, act }: { r: Row; act: (id: string, body: Record<string, unknown>, ok: string) => Promise<boolean> }) {
  const initial = r.features ?? ALL_FEATURES;
  const [sel, setSel] = useState<string[]>(initial);
  const dirty = sel.length !== initial.length || sel.some((k) => !initial.includes(k));
  const toggle = (k: string) => setSel((s) => (s.includes(k) ? s.filter((x) => x !== k) : [...s, k]));
  return (
    <div className="border-t border-[#f0e4d0] pt-4 md:col-span-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-bold">Features lock / unlock <span className="font-normal text-[#8a6a58]">({sel.length}/{FEATURES.length} unlocked)</span></h4>
        <div className="flex flex-wrap gap-1.5 text-xs font-semibold">
          {PRESETS.map((p) => <button key={p.key} onClick={() => setSel([...p.features])} className="rounded-lg border border-[#e4d3b8] bg-[#fffaf0] px-2.5 py-1.5">{p.label}</button>)}
        </div>
      </div>
      <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {FEATURES.map((f) => {
          const on = sel.includes(f.key);
          return (
            <label key={f.key} className={`flex cursor-pointer items-start gap-2 rounded-xl border px-3 py-2 text-sm ${on ? "border-emerald-300 bg-emerald-50" : "border-[#e4d3b8] bg-[#fffaf0]"}`}>
              <input type="checkbox" checked={on} onChange={() => toggle(f.key)} className="mt-1" />
              <span><b>{on ? "🔓" : "🔒"} {f.label}</b><span className="block text-xs text-[#8a6a58]">{f.hint}</span></span>
            </label>
          );
        })}
      </div>
      <button disabled={!dirty} onClick={() => act(r.id, { action: "features", features: sel }, "Features update ho gaye")} className="mt-3 rounded-lg bg-[#8d2525] px-4 py-2 text-sm font-bold text-white disabled:opacity-50">Features save karein</button>
    </div>
  );
}

function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "warn" | "bad" | "info" }) {
  const c = tone === "warn" ? "text-amber-700" : tone === "bad" ? "text-red-700" : tone === "info" ? "text-sky-700" : "text-[#3b1d12]";
  return (
    <div className="rounded-2xl bg-white p-4 shadow-sm">
      <p className="text-xs font-semibold uppercase tracking-wide text-[#8a6a58]">{label}</p>
      <p className={`mt-1 text-2xl font-extrabold ${c}`}>{value}</p>
      {sub && <p className="text-xs text-[#8a6a58]">{sub}</p>}
    </div>
  );
}
function Btn({ children, onClick, primary }: { children: React.ReactNode; onClick: () => void; primary?: boolean }) {
  return <button onClick={onClick} className={`rounded-xl px-3.5 py-2 ${primary ? "bg-[#8d2525] text-white" : "border border-[#e4d3b8] bg-[#fffaf0]"}`}>{children}</button>;
}

function AddForm({ onDone }: { onDone: (m: string) => void }) {
  const [name, setName] = useState(""); const [phone, setPhone] = useState("");
  const [plan, setPlan] = useState<"monthly" | "yearly" | "custom">("monthly");
  const [amount, setAmount] = useState<number>(PRICE.monthly);
  const [paid, setPaid] = useState<number | "">(""); const [ref, setRef] = useState("");
  const [preset, setPreset] = useState("pro");
  const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const pick = (p: typeof plan) => { setPlan(p); if (p !== "custom") setAmount(PRICE[p]); };
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr("");
    const r = await fetch("/api/owner/tenants", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, phone, plan, amount, paid: paid || 0, ref, features: PRESETS.find((p) => p.key === preset)?.features }) });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { setErr(d.error || "Nahi hua"); return; }
    setName(""); setPhone(""); setPaid(""); setRef("");
    onDone(`${d.name} add ho gaya`);
  }
  const inp = "mt-1 w-full rounded-xl border border-[#e4d3b8] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#a02d2d]";
  return (
    <details className="mt-6 rounded-2xl bg-white p-5 shadow-sm" open>
      <summary className="cursor-pointer text-lg font-bold">+ Naya astrologer add karein</summary>
      <form onSubmit={submit} className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className="text-sm font-semibold">Naam<input required value={name} onChange={(e) => setName(e.target.value)} className={inp} placeholder="Pt. Ramesh Sharma" /></label>
        <label className="text-sm font-semibold">WhatsApp number<input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" className={inp} placeholder="98xxxxxxxx" /></label>
        <label className="text-sm font-semibold">Plan
          <select value={plan} onChange={(e) => pick(e.target.value as typeof plan)} className={inp}>
            <option value="monthly">Monthly ₹749</option><option value="yearly">Yearly ₹4,999</option><option value="custom">Custom amount</option>
          </select>
        </label>
        <label className="text-sm font-semibold">Total amount (₹)<input type="number" min={0} value={amount} onChange={(e) => { setAmount(Number(e.target.value)); setPlan("custom"); }} className={inp} /></label>
        <label className="text-sm font-semibold">Abhi tak mile (₹)<input type="number" min={0} value={paid} onChange={(e) => setPaid(e.target.value === "" ? "" : Number(e.target.value))} className={inp} placeholder="0" /></label>
        <label className="text-sm font-semibold">UPI ref / UTR (optional)<input value={ref} onChange={(e) => setRef(e.target.value)} className={inp} /></label>
        <label className="text-sm font-semibold">Features
          <select value={preset} onChange={(e) => setPreset(e.target.value)} className={inp}>{PRESETS.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}</select>
        </label>
        <div className="flex items-end sm:col-span-2">
          <button disabled={busy} className="rounded-xl bg-[#8d2525] px-6 py-2.5 font-bold text-white disabled:opacity-60">{busy ? "Saving…" : "Add karein"}</button>
          <p className="ml-4 text-xs text-[#8a6a58]">Poori payment mark hote hi “join link” bhejne ka button aa jayega.</p>
        </div>
        {err && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700 sm:col-span-2 lg:col-span-4">{err}</p>}
      </form>
    </details>
  );
}

function Manage({ r, act, onDelete }: { r: Row; act: (id: string, body: Record<string, unknown>, ok: string) => Promise<boolean>; onDelete: () => void }) {
  const [amt, setAmt] = useState<number | "">(r.due > 0 ? r.due : "");
  const [mode, setMode] = useState("upi"); const [ref, setRef] = useState("");
  const [pw, setPw] = useState("");
  const [total, setTotal] = useState<number>(r.amount);
  const inp = "w-full rounded-lg border border-[#e4d3b8] px-3 py-2 text-sm outline-none focus:border-[#a02d2d]";
  const renew = r.slug && r.due === 0;
  return (
    <div className="mt-4 grid gap-5 border-t border-[#f0e4d0] pt-4 md:grid-cols-2">
      <div>
        <h4 className="text-sm font-bold">{renew ? "Renewal payment" : "Payment mili"}</h4>
        <div className="mt-2 grid grid-cols-3 gap-2">
          <input type="number" min={1} value={amt} onChange={(e) => setAmt(e.target.value === "" ? "" : Number(e.target.value))} className={inp} placeholder="₹" />
          <select value={mode} onChange={(e) => setMode(e.target.value)} className={inp}><option value="upi">UPI</option><option value="cash">Cash</option><option value="bank">Bank</option><option value="other">Other</option></select>
          <input value={ref} onChange={(e) => setRef(e.target.value)} className={inp} placeholder="UTR / note" />
        </div>
        <button disabled={!amt} onClick={async () => { if (await act(r.id, { action: renew ? "renew" : "payment", amount: amt, mode, ref }, "Payment add ho gayi")) { setAmt(""); setRef(""); } }} className="mt-2 rounded-lg bg-[#8d2525] px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{renew ? "Renew karein (+" + (r.plan === "yearly" ? "1 saal" : "30 din") + ")" : "Payment add karein"}</button>
        {r.payments.length > 0 && (
          <ul className="mt-3 space-y-1 text-sm text-[#6b4a3a]">
            {r.payments.slice().reverse().map((p) => <li key={p.id}>{dmy(p.at)} · <b>{inr(p.amount)}</b> · {p.mode.toUpperCase()}{p.ref ? ` · ${p.ref}` : ""}</li>)}
          </ul>
        )}
        <div className="mt-3 flex items-center gap-2 text-sm">
          <span className="font-semibold">Total amount:</span>
          <input type="number" min={0} value={total} onChange={(e) => setTotal(Number(e.target.value))} className={inp + " !w-28"} />
          <button onClick={() => act(r.id, { action: "update", amount: total }, "Amount update ho gaya")} className="rounded-lg border border-[#e4d3b8] px-3 py-2 font-semibold">Save</button>
        </div>
      </div>
      <div className="space-y-3 text-sm">
        {r.slug ? (
          <>
            <p><b>Username:</b> {r.username} · <b>Joined:</b> {dmy(r.onboardedAt)} · <b>Last login:</b> {dmy(r.lastSeenAt)}</p>
            <div className="flex flex-wrap gap-2">
              {r.status === "active"
                ? <button onClick={() => confirm("Account band karein? Astrologer login nahi kar payega.") && act(r.id, { action: "suspend" }, "Account band")} className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 font-semibold text-red-800">Suspend karein</button>
                : <button onClick={() => act(r.id, { action: "activate" }, "Account chalu")} className="rounded-lg bg-emerald-600 px-3 py-2 font-semibold text-white">Dobara chalu karein</button>}
            </div>
            <div className="flex gap-2">
              <input type="text" value={pw} onChange={(e) => setPw(e.target.value)} className={inp} placeholder="Naya password (8+ chars)" />
              <button disabled={pw.length < 8} onClick={async () => { if (await act(r.id, { action: "resetPassword", password: pw }, "Password badal gaya")) setPw(""); }} className="shrink-0 rounded-lg border border-[#e4d3b8] px-3 py-2 font-semibold disabled:opacity-50">Reset</button>
            </div>
          </>
        ) : null}
        <button onClick={onDelete} className="rounded-lg border border-red-300 bg-white px-3 py-2 font-semibold text-red-700">{r.slug ? "🗑 Account + data delete karein" : "Invite delete karein"}</button>
        {r.note && <p className="text-[#8a6a58]">Note: {r.note}</p>}
      </div>
      <Features r={r} act={act} />
    </div>
  );
}
