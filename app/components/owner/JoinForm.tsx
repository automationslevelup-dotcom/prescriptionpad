"use client";

import { useEffect, useState, type FormEvent } from "react";

const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30);

export function JoinForm({ token, name, rootHost }: { token: string; name: string; rootHost: string }) {
  const [slug, setSlug] = useState(slugify(name));
  const [slugState, setSlugState] = useState<{ ok: boolean; reason?: string } | null>(null);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const host = rootHost || (typeof window !== "undefined" ? window.location.host : "yoursite.com");

  useEffect(() => {
    if (!slug) { setSlugState(null); return; }
    const t = setTimeout(async () => {
      try { setSlugState(await (await fetch(`/api/join/check?slug=${encodeURIComponent(slug)}`)).json()); } catch { setSlugState(null); }
    }, 350);
    return () => clearTimeout(t);
  }, [slug]);

  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setErr("");
    try {
      const r = await fetch(`/api/join/${token}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slug, username: username || slug, password }) });
      const d = await r.json().catch(() => ({} as { error?: string; go?: string }));
      if (!r.ok) throw new Error(d.error || "Account nahi ban saka");
      window.location.href = d.go;
    } catch (x) { setErr(x instanceof Error ? x.message : "Account nahi ban saka"); setBusy(false); }
  }
  const inp = "mt-1.5 w-full rounded-xl border border-slate-200 px-4 py-3 text-base outline-none focus:border-[#a02d2d] focus:ring-2 focus:ring-[#a02d2d]/10";
  return (
    <form onSubmit={submit}>
      <div className="mb-6 text-center">
        <div className="mx-auto mb-3 grid h-14 w-14 place-items-center rounded-2xl bg-[#8d2525] text-2xl text-white">✦</div>
        <h1 className="text-2xl font-extrabold">Namaste {name} ji 🙏</h1>
        <p className="mt-1 text-sm text-slate-500">Payment mil gayi. Ab apna account banayein.</p>
      </div>
      <label className="block text-sm font-semibold text-slate-700">Aapka link
        <span className="mt-1.5 flex items-center overflow-hidden rounded-xl border border-slate-200 focus-within:border-[#a02d2d]">
          <input required value={slug} onChange={(e) => setSlug(slugify(e.target.value))} className="min-w-0 flex-1 px-4 py-3 text-base outline-none" placeholder="pandit-sharma" autoCapitalize="none" />
          <span className="bg-slate-50 px-3 py-3 text-sm text-slate-500">.{host}</span>
        </span>
        {slugState && <span className={`mt-1 block text-xs ${slugState.ok ? "text-emerald-700" : "text-red-700"}`}>{slugState.ok ? `✓ ${slug}.${host} available hai` : slugState.reason}</span>}
      </label>
      <label className="mt-4 block text-sm font-semibold text-slate-700">Username
        <input value={username} onChange={(e) => setUsername(e.target.value.toLowerCase())} className={inp} placeholder={slug || "username"} autoCapitalize="none" autoComplete="username" />
      </label>
      <label className="mt-4 block text-sm font-semibold text-slate-700">Password (8+ characters)
        <span className="relative mt-1.5 block">
          <input required minLength={8} type={show ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} className="w-full rounded-xl border border-slate-200 px-4 py-3 pr-16 text-base outline-none focus:border-[#a02d2d]" autoComplete="new-password" />
          <button type="button" onClick={() => setShow((v) => !v)} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg px-2.5 py-1.5 text-xs font-bold text-[#8d2525]">{show ? "Hide" : "Show"}</button>
        </span>
      </label>
      {err && <p className="mt-4 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{err}</p>}
      <button disabled={busy || slugState?.ok === false} className="mt-6 w-full rounded-xl bg-[#8d2525] px-4 py-3 font-bold text-white shadow-lg disabled:opacity-60">{busy ? "Account ban raha hai…" : "Account banayein"}</button>
      <p className="mt-4 text-center text-xs text-slate-400">Agle step me aap apna letterhead aur photo upload karenge.</p>
    </form>
  );
}
