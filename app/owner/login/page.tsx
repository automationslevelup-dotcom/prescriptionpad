"use client";

import { useState, type FormEvent } from "react";

export default function OwnerLogin() {
  const [u, setU] = useState(""); const [p, setP] = useState("");
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setErr("");
    try {
      const r = await fetch("/api/owner/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: u, password: p }) });
      const d = await r.json().catch(() => ({} as { error?: string }));
      if (!r.ok) throw new Error(d.error || "Login failed");
      window.location.replace("/owner");
    } catch (x) { setErr(x instanceof Error ? x.message : "Login failed"); } finally { setBusy(false); }
  }
  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <form onSubmit={submit} className="w-full max-w-sm rounded-3xl bg-white p-8 shadow-xl">
        <p className="text-xs font-bold uppercase tracking-[.22em] text-[#a02d2d]">Owner</p>
        <h1 className="mt-1 text-2xl font-extrabold">Astrologer dashboard</h1>
        <label className="mt-6 block text-sm font-semibold">Username
          <input required autoCapitalize="none" value={u} onChange={(e) => setU(e.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-200 px-4 py-3 outline-none focus:border-[#a02d2d]" />
        </label>
        <label className="mt-4 block text-sm font-semibold">Password
          <input required type="password" value={p} onChange={(e) => setP(e.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-200 px-4 py-3 outline-none focus:border-[#a02d2d]" />
        </label>
        {err && <p className="mt-4 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{err}</p>}
        <button disabled={busy} className="mt-6 w-full rounded-xl bg-[#8d2525] px-4 py-3 font-bold text-white disabled:opacity-60">{busy ? "Signing in…" : "Sign in"}</button>
      </form>
    </main>
  );
}
