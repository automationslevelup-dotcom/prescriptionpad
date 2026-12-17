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
type Act = (id: string, body: Record<string, unknown>, ok?: string) => Promise<boolean>;

const inr = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");
const dmy = (iso?: string) => (iso ? new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "—");
const PRICE = { monthly: 749, yearly: 4999 } as const;
const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("") || "?";
const HUES = ["#8d2525", "#b4571f", "#2f6b4f", "#35508f", "#6b3f8f", "#8a6a1f"];
const hue = (s: string) => HUES[[...s].reduce((a, c) => a + c.charCodeAt(0), 0) % HUES.length];

function badge(r: Row, now: number) {
  if (r.status === "suspended") return { t: "Suspended", c: "bg-slate-100 text-slate-600 ring-slate-200" };
  if (r.slug) {
    if (r.expiresAt && Date.parse(r.expiresAt) <= now) return { t: "Expired", c: "bg-red-50 text-red-700 ring-red-200" };
    if (r.due > 0) return { t: "Active · due", c: "bg-amber-50 text-amber-800 ring-amber-200" };
    return { t: "Active", c: "bg-emerald-50 text-emerald-700 ring-emerald-200" };
  }
  if (r.payState === "paid") return { t: "Paid · join baaki", c: "bg-sky-50 text-sky-700 ring-sky-200" };
  if (r.payState === "partial") return { t: "Partial", c: "bg-amber-50 text-amber-800 ring-amber-200" };
  return { t: "Payment baaki", c: "bg-red-50 text-red-700 ring-red-200" };
}

export function OwnerDashboard({ rootHost }: { rootHost: string }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"all" | "due" | "unjoined" | "active">("all");
  const [toast, setToast] = useState<{ t: string; bad?: boolean } | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [del, setDel] = useState<Row | null>(null);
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
  useEffect(() => {
    void load();
    const t = setInterval(() => { if (document.visibilityState === "visible") void load(); }, 5000); // new joins/payments show up by themselves
    const f = () => void load();
    window.addEventListener("focus", f);
    return () => { clearInterval(t); window.removeEventListener("focus", f); };
  }, [load]);

  const flash = (t: string, bad = false) => { setToast({ t, bad }); setTimeout(() => setToast(null), bad ? 5000 : 2200); };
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
  const act: Act = async (id, body, ok) => {
    try {
      const r = await fetch(`/api/owner/tenants/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { flash(d.error || "Nahi ho paya", true); return false; }
      if (ok) flash(ok);
      await load(); return true;
    } catch { flash("Network error", true); return false; }
  };

  const shown = useMemo(() => rows.filter((r) => {
    const t = q.trim().toLowerCase();
    if (t && !`${r.name} ${r.phone} ${r.slug ?? ""}`.toLowerCase().includes(t)) return false;
    if (filter === "due") return r.due > 0;
    if (filter === "unjoined") return !r.slug;
    if (filter === "active") return r.status === "active";
    return true;
  }), [rows, q, filter]);
  const count = (f: typeof filter) => rows.filter((r) => (f === "due" ? r.due > 0 : f === "unjoined" ? !r.slug : f === "active" ? r.status === "active" : true)).length;
  const open = rows.find((r) => r.id === openId) || null;

  return (
    <div className="mx-auto max-w-6xl px-4 pb-24 pt-6 sm:px-6">
      <header className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="grid h-11 w-11 place-items-center rounded-2xl bg-gradient-to-br from-[#8d2525] to-[#c0562a] text-xl text-white shadow-lg shadow-[#8d2525]/25">ॐ</div>
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[.25em] text-[#a02d2d]">Owner console</p>
            <h1 className="font-serif text-2xl font-bold leading-tight">Astrologers</h1>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => setAdding(true)} className="rounded-xl bg-[#8d2525] px-4 py-2.5 text-sm font-bold text-white shadow-md shadow-[#8d2525]/25 transition hover:bg-[#771d1d]">＋ Add astrologer</button>
          <button onClick={async () => { await fetch("/api/owner/logout", { method: "POST" }); window.location.replace("/owner/login"); }} className="hidden rounded-xl border border-[#e4d3b8] bg-white px-4 py-2.5 text-sm font-semibold sm:block">Sign out</button>
        </div>
      </header>

      {stats && (
        <section className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat icon="👥" label="Onboarded" value={`${stats.onboarded}`} sub={`${stats.total} invites`} />
          <Stat icon="💰" label="Payment mili" value={inr(stats.collected)} tone="good" />
          <Stat icon="⏳" label="Payment baaki" value={inr(stats.pending)} sub={`${stats.waitingPayment} astrologer`} tone={stats.pending > 0 ? "warn" : undefined} />
          <Stat icon="🔗" label="Join baaki" value={`${stats.paidNotJoined}`} sub="paid, link bhejo" tone={stats.paidNotJoined > 0 ? "info" : undefined} />
        </section>
      )}
      {stats && (stats.expiringSoon > 0 || stats.expired > 0 || stats.suspended > 0) && (
        <div className="mt-3 flex flex-wrap gap-2 text-xs font-semibold">
          {stats.expiringSoon > 0 && <span className="rounded-full bg-amber-50 px-3 py-1 text-amber-800 ring-1 ring-amber-200">⚠ {stats.expiringSoon} ka plan 7 din me khatam</span>}
          {stats.expired > 0 && <span className="rounded-full bg-red-50 px-3 py-1 text-red-700 ring-1 ring-red-200">{stats.expired} expired</span>}
          {stats.suspended > 0 && <span className="rounded-full bg-slate-100 px-3 py-1 text-slate-600 ring-1 ring-slate-200">{stats.suspended} suspended</span>}
        </div>
      )}

      <section className="mt-6">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-[220px] flex-1">
            <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#a08c78]">🔍</span>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Naam, phone ya link search karein" className="w-full rounded-xl border border-[#e4d3b8] bg-white py-2.5 pl-10 pr-4 text-sm outline-none focus:border-[#a02d2d]" />
          </div>
          <div className="flex gap-1 overflow-x-auto rounded-xl bg-white p-1 text-sm font-semibold shadow-sm">
            {([["all", "Sab"], ["due", "Baaki"], ["unjoined", "Join baaki"], ["active", "Active"]] as const).map(([k, l]) => (
              <button key={k} onClick={() => setFilter(k)} className={`whitespace-nowrap rounded-lg px-3 py-1.5 transition ${filter === k ? "bg-[#8d2525] text-white shadow" : "text-[#6b4a3a] hover:bg-[#fbf3e6]"}`}>{l} <span className={filter === k ? "opacity-80" : "opacity-50"}>{count(k)}</span></button>
            ))}
          </div>
        </div>
        {err && <p className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{err}</p>}
        {loading ? <p className="mt-6 text-sm text-[#8a6a58]">Loading…</p> : shown.length === 0 ? (
          <div className="mt-6 rounded-3xl bg-white p-10 text-center text-sm text-[#8a6a58] shadow-sm">{rows.length ? "Koi match nahi mila." : "Abhi koi astrologer nahi. “Add astrologer” se pehla banayein."}</div>
        ) : (
          <ul className="mt-4 space-y-3">
            {shown.map((r) => {
              const b = badge(r, now); const pct = r.amount > 0 ? Math.min(100, Math.round((r.paid / r.amount) * 100)) : 100;
              const unlocked = (r.features ?? ALL_FEATURES).length;
              return (
                <li key={r.id}>
                  <button onClick={() => setOpenId(r.id)} className="group flex w-full items-center gap-4 rounded-2xl bg-white p-4 text-left shadow-sm ring-1 ring-transparent transition hover:-translate-y-px hover:shadow-md hover:ring-[#e4c9a0]">
                    <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl text-base font-bold text-white" style={{ background: hue(r.name) }}>{initials(r.name)}</div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-base font-bold">{r.name}</span>
                        <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ring-1 ${b.c}`}>{b.t}</span>
                      </div>
                      <p className="mt-0.5 truncate text-xs text-[#8a6a58]">{r.phone || "phone nahi"} · {r.plan === "yearly" ? "Yearly" : r.plan === "monthly" ? "Monthly" : "Custom"}{r.slug ? ` · ${r.slug}.${host}` : ""}{r.slug ? ` · 🔓 ${unlocked}/${FEATURES.length}` : ""}</p>
                      <div className="mt-2 flex items-center gap-2">
                        <div className="h-1.5 w-full max-w-[220px] overflow-hidden rounded-full bg-[#f1e6d3]"><div className={`h-full rounded-full ${pct >= 100 ? "bg-emerald-500" : "bg-amber-500"}`} style={{ width: `${pct}%` }} /></div>
                        <span className="text-[11px] font-semibold text-[#6b4a3a]">{inr(r.paid)} / {inr(r.amount)}</span>
                      </div>
                    </div>
                    <div className="hidden text-right text-xs text-[#8a6a58] sm:block">
                      {r.due > 0 ? <p className="font-bold text-red-700">{inr(r.due)} baaki</p> : <p className="font-semibold text-emerald-700">Poora paid</p>}
                      {r.slug && <p className="mt-0.5">Expiry {dmy(r.expiresAt)}</p>}
                    </div>
                    <span className="text-[#c9a97c] transition group-hover:translate-x-0.5">›</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {open && <Drawer key={open.id} r={open} host={host} onClose={() => setOpenId(null)} act={act} wa={wa} copy={copy} joinLink={joinLink} siteLink={siteLink} onDelete={() => setDel(open)} />}
      {adding && <AddModal onClose={() => setAdding(false)} onDone={async (m) => { setAdding(false); flash(m); await load(); }} />}
      {del && <DeleteModal r={del} onClose={() => setDel(null)} onDone={async () => { setDel(null); setOpenId(null); flash("Delete ho gaya ✓"); await load(); }} />}
      {toast && <div className={`fixed bottom-5 left-1/2 z-[80] max-w-[90vw] -translate-x-1/2 rounded-full px-5 py-2.5 text-sm font-semibold text-white shadow-xl ${toast.bad ? "bg-red-700" : "bg-[#3a1210]"}`}>{toast.t}</div>}
    </div>
  );
}

/* ---------- pieces ---------- */
function Stat({ icon, label, value, sub, tone }: { icon: string; label: string; value: string; sub?: string; tone?: "warn" | "good" | "info" }) {
  const c = tone === "warn" ? "text-amber-700" : tone === "good" ? "text-emerald-700" : tone === "info" ? "text-sky-700" : "text-[#3b1d12]";
  return (
    <div className="rounded-2xl bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between"><p className="text-[11px] font-bold uppercase tracking-wide text-[#8a6a58]">{label}</p><span className="text-lg">{icon}</span></div>
      <p className={`mt-2 text-2xl font-extrabold ${c}`}>{value}</p>
      <p className="h-4 text-xs text-[#8a6a58]">{sub}</p>
    </div>
  );
}

function Modal({ children, onClose, title }: { children: React.ReactNode; onClose: () => void; title: string }) {
  return (
    <div className="fixed inset-0 z-[60] grid place-items-center bg-[#2a0d0b]/50 p-4 backdrop-blur-sm" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl">
        <div className="flex items-center justify-between"><h2 className="text-xl font-bold">{title}</h2><button onClick={onClose} aria-label="Close" className="rounded-full px-2 text-2xl leading-none text-[#8a6a58]">×</button></div>
        {children}
      </div>
    </div>
  );
}

function DeleteModal({ r, onClose, onDone }: { r: Row; onClose: () => void; onDone: () => void }) {
  const [typed, setTyped] = useState(""); const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const joined = !!r.slug;
  const okName = !joined || typed.trim().toLowerCase() === r.name.trim().toLowerCase();
  async function go() {
    setBusy(true); setErr("");
    try {
      const url = `/api/owner/tenants/${r.id}` + (joined ? `?confirm=${encodeURIComponent(typed.trim())}` : "");
      const x = await fetch(url, { method: "DELETE" });
      const d = await x.json().catch(() => ({}));
      if (!x.ok) { setErr(d.error || `Delete nahi hua (${x.status})`); setBusy(false); return; }
      onDone();
    } catch { setErr("Network error — dobara try karein."); setBusy(false); }
  }
  return (
    <Modal title={joined ? "Account + data delete?" : "Invite delete?"} onClose={onClose}>
      <p className="mt-3 text-sm leading-relaxed text-[#6b4a3a]">
        {joined ? <><b>{r.name}</b> ka account aur uska <b>SARA data</b> (prescriptions, clients, letterhead) hamesha ke liye delete ho jayega. Wapas nahi aayega.</> : <><b>{r.name}</b> ka invite hata diya jayega.</>}
      </p>
      {joined && (
        <label className="mt-4 block text-sm font-semibold">Confirm ke liye poora naam likhein: <span className="rounded bg-[#fbf3e6] px-1.5 py-0.5 font-bold">{r.name}</span>
          <input autoFocus value={typed} onChange={(e) => setTyped(e.target.value)} className="mt-2 w-full rounded-xl border border-[#e4d3b8] px-3 py-2.5 text-sm outline-none focus:border-red-500" placeholder={r.name} />
        </label>
      )}
      {err && <p className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">{err}</p>}
      <div className="mt-5 flex justify-end gap-2">
        <button onClick={onClose} className="rounded-xl border border-[#e4d3b8] px-4 py-2.5 text-sm font-semibold">Cancel</button>
        <button disabled={!okName || busy} onClick={go} className="rounded-xl bg-red-700 px-5 py-2.5 text-sm font-bold text-white disabled:opacity-40">{busy ? "Deleting…" : "Haan, delete karein"}</button>
      </div>
    </Modal>
  );
}

function AddModal({ onClose, onDone }: { onClose: () => void; onDone: (m: string) => void }) {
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
    onDone(`${d.name} add ho gaya`);
  }
  const inp = "mt-1 w-full rounded-xl border border-[#e4d3b8] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#a02d2d]";
  return (
    <Modal title="Naya astrologer" onClose={onClose}>
      <form onSubmit={submit} className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="text-sm font-semibold sm:col-span-2">Naam<input required autoFocus value={name} onChange={(e) => setName(e.target.value)} className={inp} placeholder="Pt. Ramesh Sharma" /></label>
        <label className="text-sm font-semibold">WhatsApp number<input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" className={inp} placeholder="98xxxxxxxx" /></label>
        <label className="text-sm font-semibold">Plan
          <select value={plan} onChange={(e) => pick(e.target.value as typeof plan)} className={inp}><option value="monthly">Monthly ₹749</option><option value="yearly">Yearly ₹4,999</option><option value="custom">Custom</option></select>
        </label>
        <label className="text-sm font-semibold">Total (₹)<input type="number" min={0} value={amount} onChange={(e) => { setAmount(Number(e.target.value)); setPlan("custom"); }} className={inp} /></label>
        <label className="text-sm font-semibold">Abhi tak mile (₹)<input type="number" min={0} value={paid} onChange={(e) => setPaid(e.target.value === "" ? "" : Number(e.target.value))} className={inp} placeholder="0" /></label>
        <label className="text-sm font-semibold">UPI ref / UTR<input value={ref} onChange={(e) => setRef(e.target.value)} className={inp} placeholder="optional" /></label>
        <label className="text-sm font-semibold">Features<select value={preset} onChange={(e) => setPreset(e.target.value)} className={inp}>{PRESETS.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}</select></label>
        {err && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700 sm:col-span-2">{err}</p>}
        <div className="flex items-center justify-between gap-3 sm:col-span-2">
          <p className="text-xs text-[#8a6a58]">Poori payment mark hote hi “join link” ka button aa jayega.</p>
          <button disabled={busy} className="shrink-0 rounded-xl bg-[#8d2525] px-6 py-2.5 font-bold text-white disabled:opacity-60">{busy ? "Saving…" : "Add karein"}</button>
        </div>
      </form>
    </Modal>
  );
}

function Switch({ on, onChange }: { on: boolean; onChange: () => void }) {
  return (
    <button role="switch" aria-checked={on} onClick={onChange} className={`relative h-6 w-11 shrink-0 rounded-full transition ${on ? "bg-emerald-500" : "bg-[#d9cbb5]"}`}>
      <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${on ? "left-[22px]" : "left-0.5"}`} />
    </button>
  );
}

function Drawer({ r, host, onClose, act, wa, copy, joinLink, siteLink, onDelete }: {
  r: Row; host: string; onClose: () => void; act: Act; wa: (r: Row) => void; copy: (t: string, l: string) => void;
  joinLink: (r: Row) => string; siteLink: (r: Row) => string; onDelete: () => void;
}) {
  const [tab, setTab] = useState<"overview" | "payments" | "features" | "account">(r.slug ? "features" : "payments");
  const tabs = [["overview", "Overview"], ["payments", "Payments"], ["features", "Features"], ["account", "Account"]] as const;
  const b = badge(r, Date.now());
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === "Escape" && onClose(); window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-[#2a0d0b]/40 backdrop-blur-[2px]" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <aside className="flex h-full w-full max-w-xl flex-col bg-[#fffaf1] shadow-2xl">
        <div className="flex items-start gap-3 border-b border-[#efe2cb] p-5">
          <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl text-base font-bold text-white" style={{ background: hue(r.name) }}>{initials(r.name)}</div>
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-lg font-bold">{r.name}</h2>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#8a6a58]"><span className={`rounded-full px-2.5 py-0.5 font-bold ring-1 ${b.c}`}>{b.t}</span>{r.phone || "phone nahi"}</div>
          </div>
          <button onClick={onClose} aria-label="Close" className="rounded-full px-2 text-3xl leading-none text-[#8a6a58]">×</button>
        </div>
        <div className="flex gap-1 border-b border-[#efe2cb] px-3 pt-2 text-sm font-semibold">
          {tabs.filter(([k]) => r.slug || k === "overview" || k === "payments").map(([k, l]) => (
            <button key={k} onClick={() => setTab(k)} className={`rounded-t-lg px-3.5 py-2 ${tab === k ? "border-b-2 border-[#8d2525] text-[#8d2525]" : "text-[#8a6a58]"}`}>{l}</button>
          ))}
        </div>
        <div className="flex-1 overflow-y-auto p-5">
          {tab === "overview" && <Overview r={r} host={host} wa={wa} copy={copy} joinLink={joinLink} siteLink={siteLink} />}
          {tab === "payments" && <Payments r={r} act={act} />}
          {tab === "features" && r.slug && <FeatureSwitches r={r} act={act} />}
          {tab === "account" && r.slug && <AccountTab r={r} act={act} />}
          <div className="mt-8 rounded-2xl border border-red-200 bg-red-50/60 p-4">
            <p className="text-sm font-bold text-red-800">Danger zone</p>
            <p className="mt-1 text-xs text-red-700/80">{r.slug ? "Account aur uska poora data hamesha ke liye hat jayega." : "Invite hata diya jayega."}</p>
            <button onClick={onDelete} className="mt-3 rounded-xl border border-red-300 bg-white px-4 py-2 text-sm font-bold text-red-700">{r.slug ? "🗑 Account + data delete" : "Invite delete"}</button>
          </div>
        </div>
      </aside>
    </div>
  );
}

function Overview({ r, host, wa, copy, joinLink, siteLink }: { r: Row; host: string; wa: (r: Row) => void; copy: (t: string, l: string) => void; joinLink: (r: Row) => string; siteLink: (r: Row) => string }) {
  const btn = "rounded-xl border border-[#e4d3b8] bg-white px-3.5 py-2 text-sm font-semibold";
  return (
    <div className="space-y-4 text-sm">
      <div className="grid grid-cols-2 gap-3">
        <Info k="Plan" v={r.plan === "yearly" ? "Yearly" : r.plan === "monthly" ? "Monthly" : "Custom"} />
        <Info k="Paid" v={`${inr(r.paid)} / ${inr(r.amount)}`} />
        <Info k="Joined" v={dmy(r.onboardedAt)} />
        <Info k="Expiry" v={dmy(r.expiresAt)} />
        <Info k="Last login" v={dmy(r.lastSeenAt)} />
        <Info k="Username" v={r.username || "—"} />
      </div>
      {r.slug && <p className="break-all rounded-xl bg-white p-3 ring-1 ring-[#efe2cb]">🌐 {r.slug}.{host}</p>}
      <div className="flex flex-wrap gap-2">
        {!r.slug && r.payState === "paid" && <button onClick={() => wa(r)} className="rounded-xl bg-[#8d2525] px-3.5 py-2 text-sm font-bold text-white">WhatsApp: join link bhejo</button>}
        {!r.slug && r.payState === "paid" && <button className={btn} onClick={() => copy(joinLink(r), "Join link")}>Join link copy</button>}
        {r.slug && <button className={btn} onClick={() => window.open(siteLink(r) + "/rx-login", "_blank")}>Site kholo ↗</button>}
        {r.slug && <button className={btn} onClick={() => wa(r)}>WhatsApp</button>}
      </div>
      {r.note && <p className="text-[#8a6a58]">Note: {r.note}</p>}
    </div>
  );
}
const Info = ({ k, v }: { k: string; v: string }) => <div className="rounded-xl bg-white p-3 ring-1 ring-[#efe2cb]"><p className="text-[11px] font-bold uppercase tracking-wide text-[#a08c78]">{k}</p><p className="mt-0.5 font-semibold">{v}</p></div>;

function Payments({ r, act }: { r: Row; act: Act }) {
  const [amt, setAmt] = useState<number | "">(r.due > 0 ? r.due : "");
  const [mode, setMode] = useState("upi"); const [ref, setRef] = useState("");
  const [total, setTotal] = useState<number>(r.amount);
  const inp = "w-full rounded-lg border border-[#e4d3b8] bg-white px-3 py-2 text-sm outline-none focus:border-[#a02d2d]";
  const renew = !!r.slug && r.due === 0;
  return (
    <div className="space-y-5 text-sm">
      <div>
        <h4 className="font-bold">{renew ? "Renewal payment" : "Payment mili"}</h4>
        <div className="mt-2 grid grid-cols-3 gap-2">
          <input type="number" min={1} value={amt} onChange={(e) => setAmt(e.target.value === "" ? "" : Number(e.target.value))} className={inp} placeholder="₹" />
          <select value={mode} onChange={(e) => setMode(e.target.value)} className={inp}><option value="upi">UPI</option><option value="cash">Cash</option><option value="bank">Bank</option><option value="other">Other</option></select>
          <input value={ref} onChange={(e) => setRef(e.target.value)} className={inp} placeholder="UTR / note" />
        </div>
        <button disabled={!amt} onClick={async () => { if (await act(r.id, { action: renew ? "renew" : "payment", amount: amt, mode, ref }, "Payment add ho gayi")) { setAmt(""); setRef(""); } }} className="mt-2 rounded-xl bg-[#8d2525] px-4 py-2 font-bold text-white disabled:opacity-40">{renew ? `Renew karein (+${r.plan === "yearly" ? "1 saal" : "30 din"})` : "Payment add karein"}</button>
      </div>
      {r.payments.length > 0 && (
        <ul className="divide-y divide-[#efe2cb] rounded-xl bg-white ring-1 ring-[#efe2cb]">
          {r.payments.slice().reverse().map((p) => <li key={p.id} className="flex justify-between px-3 py-2"><span>{dmy(p.at)} · {p.mode.toUpperCase()}{p.ref ? ` · ${p.ref}` : ""}</span><b>{inr(p.amount)}</b></li>)}
        </ul>
      )}
      <div className="flex items-center gap-2">
        <span className="font-semibold">Total amount:</span>
        <input type="number" min={0} value={total} onChange={(e) => setTotal(Number(e.target.value))} className={inp + " !w-28"} />
        <button onClick={() => act(r.id, { action: "update", amount: total }, "Amount update ho gaya")} className="rounded-lg border border-[#e4d3b8] bg-white px-3 py-2 font-semibold">Save</button>
      </div>
    </div>
  );
}

/** Switches save immediately — the astrologer's open page locks within seconds (it polls). */
function FeatureSwitches({ r, act }: { r: Row; act: Act }) {
  const server = r.features ?? ALL_FEATURES;
  const [sel, setSel] = useState<string[]>(server);
  const [saving, setSaving] = useState(false);
  useEffect(() => { setSel(r.features ?? ALL_FEATURES); }, [r.features]);
  async function save(next: string[]) {
    const prev = sel; setSel(next); setSaving(true);
    const ok = await act(r.id, { action: "features", features: next }, next.length < prev.length ? "Lock ho gaya 🔒 (turant)" : "Unlock ho gaya 🔓");
    if (!ok) setSel(prev);
    setSaving(false);
  }
  const toggle = (k: string) => save(sel.includes(k) ? sel.filter((x) => x !== k) : [...sel, k]);
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-bold">{sel.length}/{FEATURES.length} unlocked {saving && <span className="font-normal text-[#a08c78]">· saving…</span>}</p>
        <div className="flex gap-1.5 text-xs font-semibold">{PRESETS.map((p) => <button key={p.key} onClick={() => save([...p.features])} className="rounded-lg border border-[#e4d3b8] bg-white px-2.5 py-1.5">{p.label.split(" (")[0]}</button>)}</div>
      </div>
      <ul className="mt-3 space-y-2">
        {FEATURES.map((f) => {
          const on = sel.includes(f.key);
          return (
            <li key={f.key} className={`flex items-center gap-3 rounded-2xl border px-4 py-3 ${on ? "border-emerald-200 bg-white" : "border-[#efe2cb] bg-[#fbf3e6]"}`}>
              <span className="text-xl">{on ? "🔓" : "🔒"}</span>
              <div className="min-w-0 flex-1"><p className="text-sm font-bold">{f.label}</p><p className="truncate text-xs text-[#8a6a58]">{f.hint}</p></div>
              <Switch on={on} onChange={() => toggle(f.key)} />
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-xs text-[#8a6a58]">Toggle karte hi save ho jata hai. Astrologer ka khula page bina refresh ~6 sec me lock/unlock ho jata hai.</p>
    </div>
  );
}

function AccountTab({ r, act }: { r: Row; act: Act }) {
  const [pw, setPw] = useState("");
  const inp = "w-full rounded-lg border border-[#e4d3b8] bg-white px-3 py-2 text-sm outline-none focus:border-[#a02d2d]";
  return (
    <div className="space-y-5 text-sm">
      <div>
        <h4 className="font-bold">Account status</h4>
        <div className="mt-2">
          {r.status === "active"
            ? <button onClick={() => confirm("Account band karein? Astrologer turant logout ho jayega.") && act(r.id, { action: "suspend" }, "Account band")} className="rounded-xl border border-red-200 bg-red-50 px-4 py-2 font-semibold text-red-800">Suspend karein</button>
            : <button onClick={() => act(r.id, { action: "activate" }, "Account chalu")} className="rounded-xl bg-emerald-600 px-4 py-2 font-semibold text-white">Dobara chalu karein</button>}
        </div>
      </div>
      <div>
        <h4 className="font-bold">Password reset</h4>
        <div className="mt-2 flex gap-2">
          <input type="text" value={pw} onChange={(e) => setPw(e.target.value)} className={inp} placeholder="Naya password (8+ chars)" />
          <button disabled={pw.length < 8} onClick={async () => { if (await act(r.id, { action: "resetPassword", password: pw }, "Password badal gaya")) setPw(""); }} className="shrink-0 rounded-lg border border-[#e4d3b8] bg-white px-4 py-2 font-semibold disabled:opacity-40">Reset</button>
        </div>
      </div>
    </div>
  );
}
