"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { DashboardShell } from "./DashboardShell";
import { brandingReady } from "@/lib/prescriptionPad/branding";
import { detectFrame } from "@/lib/frameDetect";
import type { Frame } from "@/lib/prescriptionPad/frame";
import { THEMES, SAFE, drawLetterhead, toJpeg, toPng, canvasToJpeg, LH_W, LH_H, type LetterheadSpec, type ThemeKey } from "@/lib/letterheadGen";

type B = {
  brandName: string; astrologerName: string; subheading: string; tagline: string; paragraphs: string[];
  phone: string; email: string; address: string; timings: string; accent: string;
  v: { letterhead: number | null; photo: number | null; signature: number | null };
};
type Kind = "letterhead" | "photo" | "signature";

const card = "rounded-2xl bg-white p-5 shadow-sm sm:p-6";
const inp = "mt-1.5 w-full rounded-xl border border-[#e4d3b8] bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#a02d2d]";
const btn = "rounded-xl px-4 py-2.5 text-sm font-bold disabled:opacity-50";

async function put(kind: Kind, blob: Blob) {
  const r = await fetch(`/api/branding/asset/${kind}`, { method: "PUT", headers: { "Content-Type": blob.type }, body: blob });
  const d = await r.json().catch(() => ({} as { error?: string }));
  if (!r.ok) throw new Error(d.error || "Upload nahi hua");
}

export function BrandingSettings() {
  const first = useSearchParams().get("first") === "1";
  const [b, setB] = useState<B | null>(null);
  const [msg, setMsg] = useState<{ t: string; ok: boolean } | null>(null);
  const [busy, setBusy] = useState("");
  const flash = (t: string, ok = true) => { setMsg({ t, ok }); setTimeout(() => setMsg(null), 3500); };

  const load = useCallback(async () => { setB(await (await fetch("/api/branding", { cache: "no-store" })).json()); }, []);
  useEffect(() => { void load(); }, [load]);

  async function saveText(next: B) {
    setBusy("text");
    try {
      const r = await fetch("/api/branding", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(next) });
      if (!r.ok) throw new Error("Save nahi hua");
      setB({ ...(await r.json()), v: next.v }); await brandingReady(true); flash("Details save ho gayi ✓");
    } catch (e) { flash(e instanceof Error ? e.message : "Save nahi hua", false); } finally { setBusy(""); }
  }
  async function upload(kind: Kind, blob: Blob, okMsg: string, thenPad = false, accent?: string, frame?: Frame | null) {
    setBusy(kind);
    try {
      await put(kind, blob);
      if (kind === "letterhead") await fetch("/api/branding", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ frame: frame ?? null }) });
      if (accent) await fetch("/api/branding", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ accent }) }); // PDF headings match the generated letterhead
      await load(); await brandingReady(true); flash(okMsg);
      // letterhead saved → straight to creating a prescription on it
      if (thenPad) setTimeout(() => { window.location.href = "/prescription-pad"; }, 900);
    } catch (e) { flash(e instanceof Error ? e.message : "Upload nahi hua", false); } finally { setBusy(""); }
  }
  async function remove(kind: Kind) {
    setBusy(kind);
    try { await fetch(`/api/branding/asset/${kind}`, { method: "DELETE" }); await load(); await brandingReady(true); flash("Hata diya"); } finally { setBusy(""); }
  }

  if (!b) return <DashboardShell active="Branding"><p className="text-sm text-[#8a6a58]">Loading…</p></DashboardShell>;
  const done = [!!b.v.letterhead, !!b.v.photo, b.astrologerName.trim().length > 0 && b.paragraphs.length > 0 && b.phone.trim().length > 0];

  return (
    <DashboardShell active="Branding">
      <div className="mx-auto max-w-4xl">
        <p className="text-[11px] font-semibold uppercase tracking-[.22em] text-[#a02d2d]">Setup</p>
        <h1 className="font-serif text-3xl font-bold">Branding & Letterhead</h1>
        <p className="mt-1 text-sm text-[#6b4a3a]">Yahan ek baar set karein. Ab har prescription aur report PDF me aapka hi letterhead, photo aur naam aayega.</p>

        {first && (
          <div className="mt-5 rounded-2xl border border-[#e8cf92] bg-[#fff6dc] p-5">
            <p className="font-bold">Swagat hai! Bas 3 kaam baaki hain 👇</p>
            <ol className="mt-2 space-y-1 text-sm">
              <li>{done[0] ? "✅" : "⬜"} Letterhead banayein ya upload karein</li>
              <li>{done[1] ? "✅" : "⬜"} Apni photo lagayein (About page ke liye)</li>
              <li>{done[2] ? "✅" : "⬜"} Naam, phone aur intro likhein</li>
            </ol>
          </div>
        )}

        <LetterheadCard b={b} busy={busy === "letterhead"} onSave={(blob, accent, frame) => upload("letterhead", blob, "Letterhead save ho gaya ✓ Prescription page khul raha hai…", true, accent, frame)} onRemove={() => remove("letterhead")} onWarn={(t) => flash(t, false)} />

        <section className={`${card} mt-6`}>
          <h2 className="text-xl font-bold">Photo & signature</h2>
          <p className="mt-1 text-sm text-[#6b4a3a]">Photo “About the astrologer” page par aati hai. Signature (optional) har prescription ke end me.</p>
          <div className="mt-4 grid gap-5 sm:grid-cols-2">
            <ImagePick title="Aapki photo" hint="Seedhi, clear photo (portrait)" kind="photo" v={b.v.photo} busy={busy === "photo"} onFile={async (f) => { try { const { blob } = await toJpeg(f, 520, 640); await upload("photo", blob, "Photo save ho gayi ✓"); } catch (e) { flash(e instanceof Error ? e.message : "Photo nahi lagi", false); } }} onRemove={() => remove("photo")} />
            <ImagePick title="Signature (optional)" hint="Safed/transparent background par PNG best" kind="signature" v={b.v.signature} busy={busy === "signature"} onFile={async (f) => { try { await upload("signature", await toPng(f), "Signature save ho gaya ✓"); } catch (e) { flash(e instanceof Error ? e.message : "Signature nahi laga", false); } }} onRemove={() => remove("signature")} />
          </div>
        </section>

        <DetailsCard b={b} busy={busy === "text"} onSave={saveText} />
      </div>
      {msg && <div className={`fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-full px-5 py-2.5 text-sm font-semibold text-white shadow-lg ${msg.ok ? "bg-[#3a1210]" : "bg-red-700"}`}>{msg.t}</div>}
    </DashboardShell>
  );
}

/* ================= letterhead ================= */
function LetterheadCard({ b, busy, onSave, onRemove, onWarn }: { b: B; busy: boolean; onSave: (blob: Blob, accent?: string, frame?: Frame | null) => void; onRemove: () => void; onWarn: (t: string) => void }) {
  const [mode, setMode] = useState<"make" | "upload">("make");
  const [spec, setSpec] = useState<LetterheadSpec>({
    theme: "maroon", name: b.astrologerName || b.brandName, subtitle: b.subheading,
    contact: [b.phone, b.email].filter(Boolean).join("   |   "),
    line1: b.timings, line2: "", line3: b.address, sideStrip: true,
  });
  const canvas = useRef<HTMLCanvasElement>(null);
  const [upImg, setUpImg] = useState<string | null>(null);
  const [upBlob, setUpBlob] = useState<Blob | null>(null);
  const [guide, setGuide] = useState(true);
  const [fr, setFr] = useState<Frame>({ l: 33, r: 195, t: 64, b: 232 });
  const set = <K extends keyof LetterheadSpec>(k: K, v: LetterheadSpec[K]) => setSpec((s) => ({ ...s, [k]: v }));

  useEffect(() => { if (mode === "make" && canvas.current) void drawLetterhead(canvas.current, spec); }, [spec, mode]);

  async function pickFile(f: File | undefined) {
    if (!f) return;
    try {
      if (f.type === "application/pdf") { onWarn("PDF nahi, JPG ya PNG image upload karein."); return; }
      const { blob, aspectOff } = await toJpeg(f, LH_W, LH_H);
      if (aspectOff > 0.04) onWarn("Image A4 size ki nahi hai, isliye kinare thode cut ho sakte hain. A4 portrait image behtar rahegi.");
      setUpBlob(blob); setUpImg(URL.createObjectURL(blob));
      try { setFr(await detectFrame(blob)); } catch { setFr({ l: 8, r: 202, t: 64, b: 250 }); }
    } catch (e) { onWarn(e instanceof Error ? e.message : "Image nahi khuli"); }
  }
  const current = b.v.letterhead ? `/api/branding/asset/letterhead?v=${b.v.letterhead}` : null;
  const previewSrc = mode === "upload" ? (upImg ?? current) : null;

  return (
    <section className={`${card} mt-6`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-bold">Letterhead</h2>
        <span className={`rounded-full px-3 py-1 text-xs font-bold ${b.v.letterhead ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-900"}`}>{b.v.letterhead ? "✓ Aapka letterhead laga hai" : "Abhi aapka letterhead nahi laga"}</span>
      </div>
      <div className="mt-4 inline-flex rounded-xl bg-[#f6ecd9] p-1 text-sm font-semibold">
        <button onClick={() => setMode("make")} className={`rounded-lg px-4 py-2 ${mode === "make" ? "bg-[#8d2525] text-white" : ""}`}>✨ Yahin banayein</button>
        <button onClick={() => setMode("upload")} className={`rounded-lg px-4 py-2 ${mode === "upload" ? "bg-[#8d2525] text-white" : ""}`}>⬆ Apna letterhead upload</button>
      </div>

      <div className="mt-5 grid gap-6 md:grid-cols-[1fr_300px]">
        <div className="order-2 md:order-1">
          {mode === "make" ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm font-semibold sm:col-span-2">Naam (header me bada)<input value={spec.name} onChange={(e) => set("name", e.target.value)} className={inp} /></label>
              <label className="text-sm font-semibold sm:col-span-2">Subtitle<input value={spec.subtitle} onChange={(e) => set("subtitle", e.target.value)} className={inp} placeholder="Vedic Astrologer · Numerologist · Vastu" /></label>
              <label className="text-sm font-semibold sm:col-span-2">Contact line<input value={spec.contact} onChange={(e) => set("contact", e.target.value)} className={inp} placeholder="+91 98765 43210   |   name@email.com" /></label>
              <label className="text-sm font-semibold sm:col-span-2">Footer line 1 (timings)<input value={spec.line1} onChange={(e) => set("line1", e.target.value)} className={inp} placeholder="सुबह 10:00 से 1:00 · शाम 5:00 से 8:00" /></label>
              <label className="text-sm font-semibold sm:col-span-2">Footer line 2 (services)<input value={spec.line2} onChange={(e) => set("line2", e.target.value)} className={inp} placeholder="कुण्डली निर्माण, वास्तु सलाह, रत्न मार्गदर्शन" /></label>
              <label className="text-sm font-semibold sm:col-span-2">Footer line 3 (address / website)<input value={spec.line3} onChange={(e) => set("line3", e.target.value)} className={inp} /></label>
              <div className="sm:col-span-2">
                <p className="text-sm font-semibold">Rang</p>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  {(Object.keys(THEMES) as ThemeKey[]).map((k) => (
                    <button key={k} onClick={() => set("theme", k)} className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-sm ${spec.theme === k ? "border-[#8d2525] ring-2 ring-[#8d2525]/20" : "border-[#e4d3b8]"}`}>
                      <span className="h-4 w-4 rounded-full" style={{ background: THEMES[k].band, boxShadow: `0 0 0 2px ${THEMES[k].accent}` }} />{THEMES[k].label}
                    </button>
                  ))}
                </div>
                <label className="mt-3 flex items-center gap-2 text-sm"><input type="checkbox" checked={spec.sideStrip} onChange={(e) => set("sideStrip", e.target.checked)} /> Left side पंचतत्व strip dikhayein</label>
              </div>
              <div className="sm:col-span-2">
                <button disabled={busy} onClick={async () => { if (canvas.current) onSave(await canvasToJpeg(canvas.current), THEMES[spec.theme].band); }} className={`${btn} bg-[#8d2525] text-white`}>{busy ? "Saving…" : "Is letterhead ko use karein"}</button>
              </div>
            </div>
          ) : (
            <div>
              <div className="rounded-xl bg-[#fff6dc] p-4 text-sm leading-relaxed">
                <b>Apna letterhead upload karne ke niyam</b>
                <ul className="mt-1 list-disc pl-5">
                  <li>A4 portrait image (JPG/PNG), jaise 2480×3508 ya 1240×1754.</li>
                  <li>Header aur footer jaisa chahein rakhein. Image chunte hi <b>khaali area auto-detect</b> ho jata hai (hara box); zarurat ho to sliders se adjust karein.</li>
                  <li>Prescription usi hare box ke andar, ek page me fit hoke banegi.</li>
                </ul>
              </div>
              <label className={`${btn} mt-4 inline-block cursor-pointer bg-[#8d2525] text-center text-white`}>
                {upBlob ? "Doosri image chunein" : "Image chunein"}
                <input type="file" accept="image/jpeg,image/png" className="hidden" onChange={(e) => void pickFile(e.target.files?.[0])} />
              </label>

              {upBlob && (
                <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm">
                  <b>Prescription ka area (auto-detect ho gaya)</b>
                  <p className="mt-1 text-xs text-[#5a6b4a]">Hare box ke andar hi sab likha jayega. Header/footer se na takraye, aise adjust karein.</p>
                  {([["t", "Upar se (header ke baad)", 20, 130], ["b", "Neeche tak (footer se pehle)", 150, 290], ["l", "Left margin", 3, 60], ["r", "Right tak", 120, 207]] as const).map(([k, label, lo, hi]) => (
                    <label key={k} className="mt-2 flex items-center gap-3 text-xs"><span className="w-40">{label}</span>
                      <input type="range" min={lo} max={hi} value={fr[k]} onChange={(e) => setFr((f) => ({ ...f, [k]: Number(e.target.value) }))} className="flex-1" /><span className="w-12 text-right">{fr[k]} mm</span></label>
                  ))}
                </div>
              )}
              {upBlob && <button disabled={busy} onClick={() => onSave(upBlob, undefined, fr)} className={`${btn} ml-2 bg-emerald-700 text-white`}>{busy ? "Saving…" : "Ise save karein"}</button>}
            </div>
          )}
          {b.v.letterhead && <button onClick={onRemove} className="mt-4 text-sm font-semibold text-red-700 underline">Mera letterhead hata kar sample par wapas jayein</button>}
        </div>

        <div className="order-1 md:order-2">
          <div className="relative mx-auto w-full max-w-[300px] overflow-hidden rounded-lg border border-[#e4d3b8] bg-white shadow" style={{ aspectRatio: `${LH_W} / ${LH_H}` }}>
            {mode === "make" ? <canvas ref={canvas} className="h-full w-full" /> : previewSrc ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={previewSrc} alt="Letterhead preview" className="h-full w-full object-fill" /> : <div className="grid h-full w-full place-items-center bg-[#fffaf0] p-4 text-center text-xs text-[#a08c78]">Aapka letterhead yahan dikhega<br />(image chunne ke baad)</div>}
            {guide && <div aria-hidden className="pointer-events-none absolute border-2 border-dashed border-emerald-500/80 bg-emerald-400/10" style={mode === "upload" && upBlob ? { left: `${(fr.l / 210) * 100}%`, right: `${(1 - fr.r / 210) * 100}%`, top: `${(fr.t / 297) * 100}%`, bottom: `${(1 - fr.b / 297) * 100}%` } : { left: `${SAFE.left * 100}%`, right: `${(1 - SAFE.right) * 100}%`, top: `${SAFE.top * 100}%`, bottom: `${(1 - SAFE.bottom) * 100}%` }} />}
          </div>
          <label className="mt-2 flex items-center justify-center gap-2 text-xs text-[#6b4a3a]"><input type="checkbox" checked={guide} onChange={(e) => setGuide(e.target.checked)} /> Prescription ka area dikhayein (hara box)</label>
        </div>
      </div>
    </section>
  );
}

function ImagePick({ title, hint, kind, v, busy, onFile, onRemove }: { title: string; hint: string; kind: Kind; v: number | null; busy: boolean; onFile: (f: File) => void; onRemove: () => void }) {
  return (
    <div className="rounded-xl border border-[#efe2c9] p-4">
      <p className="font-semibold">{title}</p>
      <p className="text-xs text-[#8a6a58]">{hint}</p>
      <div className="mt-3 flex items-center gap-4">
        <div className="grid h-24 w-20 place-items-center overflow-hidden rounded-lg border border-dashed border-[#d9c39b] bg-[#fffaf0] text-xs text-[#a08c78]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {v ? <img src={`/api/branding/asset/${kind}?v=${v}`} alt={title} className={`h-full w-full ${kind === "photo" ? "object-cover" : "object-contain"}`} /> : "Nahi hai"}
        </div>
        <div className="space-y-2">
          <label className={`${btn} inline-block cursor-pointer bg-[#8d2525] text-white`}>{busy ? "Saving…" : v ? "Badlein" : "Upload"}
            <input type="file" accept="image/png,image/jpeg" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) onFile(f); }} />
          </label>
          {v && <button onClick={onRemove} className="block text-xs font-semibold text-red-700 underline">Hatayein</button>}
        </div>
      </div>
    </div>
  );
}

/* ================= text details ================= */
function DetailsCard({ b, busy, onSave }: { b: B; busy: boolean; onSave: (b: B) => void }) {
  const [f, setF] = useState<B>(b);
  const [about, setAbout] = useState(b.paragraphs.join("\n\n"));
  useEffect(() => { setF(b); setAbout(b.paragraphs.join("\n\n")); }, [b]);
  const set = <K extends keyof B>(k: K, v: B[K]) => setF((s) => ({ ...s, [k]: v }));
  return (
    <section className={`${card} mt-6`}>
      <h2 className="text-xl font-bold">Naam & About page</h2>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="text-sm font-semibold">App / brand ka naam<input value={f.brandName} onChange={(e) => set("brandName", e.target.value)} className={inp} /></label>
        <label className="text-sm font-semibold">Aapka naam (About page par)<input value={f.astrologerName} onChange={(e) => set("astrologerName", e.target.value)} className={inp} /></label>
        <label className="text-sm font-semibold">Phone<input value={f.phone} onChange={(e) => set("phone", e.target.value)} className={inp} /></label>
        <label className="text-sm font-semibold">Email<input value={f.email} onChange={(e) => set("email", e.target.value)} className={inp} /></label>
        <label className="text-sm font-semibold">Timings<input value={f.timings} onChange={(e) => set("timings", e.target.value)} className={inp} /></label>
        <label className="text-sm font-semibold">Address / website<input value={f.address} onChange={(e) => set("address", e.target.value)} className={inp} /></label>
        <div className="sm:col-span-2">
          <p className="text-sm font-semibold">PDF ke headings / banners ka rang <span className="font-normal text-[#8a6a58]">(apne letterhead se milta hua chunein)</span></p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {["", "#0b3d91", "#124a36", "#b3430e", "#5b2a86", "#222222"].map((c) => (
              <button key={c || "default"} type="button" onClick={() => set("accent", c)} title={c || "Original maroon"} className={`h-9 w-9 rounded-full border-2 ${f.accent === c ? "border-[#3a1210] ring-2 ring-[#8d2525]/30" : "border-white shadow"}`} style={{ background: c || "#801220" }} />
            ))}
            <input type="color" value={f.accent || "#801220"} onChange={(e) => set("accent", e.target.value)} className="h-9 w-12 cursor-pointer rounded-lg border border-[#e4d3b8]" aria-label="Custom colour" />
            <span className="text-xs text-[#8a6a58]">{f.accent ? f.accent : "Original maroon"}</span>
          </div>
        </div>
        <label className="text-sm font-semibold sm:col-span-2">Subheading<input value={f.subheading} onChange={(e) => set("subheading", e.target.value)} className={inp} /></label>
        <label className="text-sm font-semibold sm:col-span-2">Tagline<input value={f.tagline} onChange={(e) => set("tagline", e.target.value)} className={inp} /></label>
        <label className="text-sm font-semibold sm:col-span-2">Aapke baare me (har paragraph ke beech khaali line chhodein; **mote** shabd ke liye ** lagayein)
          <textarea rows={9} value={about} onChange={(e) => setAbout(e.target.value)} className={inp} />
        </label>
      </div>
      <button disabled={busy} onClick={() => onSave({ ...f, paragraphs: about.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean) })} className={`${btn} mt-4 bg-[#8d2525] text-white`}>{busy ? "Saving…" : "Save karein"}</button>
    </section>
  );
}
