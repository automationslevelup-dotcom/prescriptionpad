"use client";

import { useEffect, useId, useRef, useState } from "react";
import { localMatches, type PlaceHit } from "@/lib/places";

export type PickedPlace = { lat: number; lon: number; tz: string };

const CSS = `
@keyframes pi-pop{0%{opacity:0;transform:translateY(-6px) scale(.98)}100%{opacity:1;transform:none}}
@keyframes pi-item{0%{opacity:0;transform:translateX(-8px)}100%{opacity:1;transform:none}}
@keyframes pi-shim{0%{background-position:-240px 0}100%{background-position:240px 0}}
@keyframes pi-spin{to{transform:rotate(360deg)}}
@keyframes pi-check{0%{transform:scale(0) rotate(-40deg)}60%{transform:scale(1.3)}100%{transform:scale(1)}}
@keyframes pi-ring{0%{box-shadow:0 0 0 0 rgba(22,140,70,.45)}100%{box-shadow:0 0 0 10px rgba(22,140,70,0)}}
.pi-list{animation:pi-pop .16s ease-out;transform-origin:top}
.pi-opt{animation:pi-item .22s ease-out both}
.pi-pin{transition:transform .2s ease}
.pi-opt:hover .pi-pin,.pi-opt[aria-selected="true"] .pi-pin{transform:translateY(-2px) scale(1.18)}
.pi-skel{background:linear-gradient(90deg,#f3eadb 0%,#fff8ea 50%,#f3eadb 100%);background-size:480px 100%;animation:pi-shim 1.1s linear infinite}
.pi-spin{animation:pi-spin .7s linear infinite}
.pi-check{animation:pi-check .35s cubic-bezier(.3,1.4,.5,1) both,pi-ring .7s ease-out}
@media (prefers-reduced-motion:reduce){.pi-list,.pi-opt,.pi-skel,.pi-spin,.pi-check{animation:none!important}}
`;

const Pin = ({ className = "", size = 18 }: { className?: string; size?: number }) => (
  <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21Z" fill="currentColor" opacity=".16" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    <circle cx="12" cy="9.5" r="2.4" fill="currentColor" />
  </svg>
);

/** wrap the part of `name` that matches what was typed */
function Hl({ name, q }: { name: string; q: string }) {
  const i = name.toLowerCase().indexOf(q.trim().toLowerCase());
  if (i < 0 || !q.trim()) return <>{name}</>;
  return <>{name.slice(0, i)}<mark className="rounded-sm bg-[#fde7b3] px-0 text-inherit">{name.slice(i, i + q.trim().length)}</mark>{name.slice(i + q.trim().length)}</>;
}

/**
 * Birth-place search box. Shows built-in cities instantly, then any town / village / city
 * (India first, worldwide) from /api/places. Picking a result gives exact coordinates + timezone,
 * so the kundli (and especially the D9, which flips with the lagna) is computed for the right spot.
 */
export function PlaceInput({
  value, onTextChange, onPick, onCommit, resolved, note, noteTone = "ok", inputClassName = "", placeholder = "Type city, town or village… / शहर लिखें", ariaLabel = "Birth place",
}: {
  value: string;
  onTextChange: (text: string) => void;
  onPick: (label: string, p: PickedPlace) => void;
  /** called when the field loses focus without picking (parent lets the server resolve the typed text) */
  onCommit?: () => void;
  /** true once the text is tied to real coordinates */
  resolved: boolean;
  note?: string;
  noteTone?: "ok" | "error";
  inputClassName?: string;
  placeholder?: string;
  ariaLabel?: string;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [hits, setHits] = useState<PlaceHit[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [active, setActive] = useState(-1);
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const t = q.trim();
    if (t.length < 2) { setHits([]); setLoading(false); setFailed(false); return; }
    setHits(localMatches(t)); // instant
    setLoading(true); setFailed(false);
    const ctl = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const r = await fetch(`/api/places?q=${encodeURIComponent(t)}`, { signal: ctl.signal });
        const j = await r.json();
        if (!r.ok || !j.ok) throw new Error("bad");
        setHits(j.results as PlaceHit[]);
        setFailed(!!j.degraded);
        setActive(-1);
      } catch (e) {
        if ((e as Error).name !== "AbortError") setFailed(true);
      } finally {
        if (!ctl.signal.aborted) setLoading(false);
      }
    }, 250);
    return () => { clearTimeout(timer); ctl.abort(); };
  }, [q]);

  useEffect(() => { // keep the keyboard-highlighted row in view
    if (active < 0) return;
    (listRef.current?.children[active] as HTMLElement | undefined)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const pick = (h: PlaceHit) => {
    onPick(h.label, { lat: h.lat, lon: h.lon, tz: h.tz });
    setOpen(false); setQ(""); setHits([]); setActive(-1);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setActive((a) => Math.min(hits.length - 1, a + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
    else if (e.key === "Enter" && open && hits.length) { e.preventDefault(); pick(hits[active >= 0 ? active : 0]); }
    else if (e.key === "Escape") setOpen(false);
  };

  const showList = open && value.trim().length >= 2 && !resolved;
  const typed = q.trim();
  const listId = `pi-list-${uid}`;

  return (
    <div className="relative">
      <style>{CSS}</style>
      <input
        role="combobox"
        aria-label={ariaLabel}
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={active >= 0 ? `pi-opt-${uid}-${active}` : undefined}
        autoComplete="off"
        spellCheck={false}
        className={inputClassName}
        style={{ paddingRight: 38 }}
        placeholder={placeholder}
        value={value}
        onChange={(e) => { setQ(e.target.value); onTextChange(e.target.value); setOpen(true); setActive(-1); }}
        onFocus={() => { if (!resolved && value.trim().length >= 2) { setQ(value); setOpen(true); } }}
        onBlur={() => { setOpen(false); onCommit?.(); }}
        onKeyDown={onKeyDown}
      />
      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2">
        {loading
          ? <svg className="pi-spin text-[#8a2020]/60" width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity=".25" strokeWidth="3" /><path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" /></svg>
          : resolved
            ? <span key={value} className="pi-check grid h-5 w-5 place-items-center rounded-full bg-[#168c46] text-white"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" /></svg></span>
            : <Pin className="text-[#8a2020]/45" />}
      </span>

      {showList && (
        <ul id={listId} ref={listRef} role="listbox" className="pi-list absolute left-0 right-0 z-[60] mt-1.5 max-h-72 overflow-y-auto rounded-xl border border-[#8a2020]/15 bg-white py-1 shadow-[0_14px_40px_-12px_rgba(90,30,10,.45)]">
          {hits.map((h, i) => (
            <li
              key={`${h.label}-${h.lat}-${h.lon}`}
              id={`pi-opt-${uid}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => { e.preventDefault(); pick(h); }}
              onMouseEnter={() => setActive(i)}
              className={`pi-opt flex min-h-[46px] cursor-pointer items-center gap-3 px-3 py-2 ${i === active ? "bg-[#fdf3d6]" : ""}`}
              style={{ animationDelay: `${Math.min(i, 8) * 28}ms` }}
            >
              <Pin className="pi-pin shrink-0 text-[#8a2020]" size={20} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-bold text-ink"><Hl name={h.name} q={typed} /></span>
                <span className="block truncate text-xs text-ink/55">{h.sub}</span>
              </span>
              {h.local && <span className="shrink-0 rounded-full bg-[#fdf3d6] px-2 py-0.5 text-[10px] font-bold text-[#8a5a10]">Popular</span>}
            </li>
          ))}
          {loading && !hits.length && [0, 1, 2].map((i) => (
            <li key={i} aria-hidden="true" className="flex items-center gap-3 px-3 py-2.5">
              <span className="pi-skel h-5 w-5 rounded-full" />
              <span className="flex-1 space-y-1.5"><span className="pi-skel block h-3 w-2/5 rounded" /><span className="pi-skel block h-2.5 w-3/5 rounded" /></span>
            </li>
          ))}
          {!loading && !hits.length && (
            <li className="px-3 py-3 text-sm text-ink/60">
              {failed
                ? "Search service abhi reachable nahi hai — poora naam likh kar field se bahar click karein, hum dobara try karenge."
                : <>&ldquo;{typed || value}&rdquo; nahi mila. Spelling check karein, Hindi ya English dono chalte hain, ya paas ka bada shehar chunein.</>}
            </li>
          )}
          {loading && hits.length > 0 && <li aria-hidden="true" className="px-3 pb-1 pt-0.5 text-[10px] text-ink/40">aur results dhundh rahe hain…</li>}
        </ul>
      )}

      {note ? (
        <p className={`mt-1.5 text-xs font-semibold ${noteTone === "error" ? "text-rose-600" : "text-[#168c46]"}`} role={noteTone === "error" ? "alert" : undefined}>{note}</p>
      ) : !resolved && value.trim().length >= 2 ? (
        <p className="mt-1.5 text-xs text-[#8a5a10]">Tip: list se shehar chuniye — exact location se D1/D9 sahi banega.</p>
      ) : null}
    </div>
  );
}
