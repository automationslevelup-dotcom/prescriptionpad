"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";

/** Name of the astrologer whose site this is — provided once by the root layout. */
export interface BrandInfo { brandName: string; astrologerName: string; /** unlocked feature keys (kept live) */ features: string[] }
const BrandContext = createContext<BrandInfo>({ brandName: "Prescription Pad", astrologerName: "", features: [] });

const POLL_MS = 6000;

/** Which feature a pad URL needs (null = always allowed). */
export function featureForPath(path: string): string | null {
  const p = path.replace(/\/+$/, "");
  if (p === "/prescription-pad/earnings") return "earnings";
  if (p === "/prescription-pad/calendar") return "calendar";
  if (p === "/prescription-pad/client-hub") return "clientHub";
  if (p === "/prescription-pad/booking") return "booking";
  if (p.startsWith("/prescription-pad/astro")) return "advanced";
  if (/^\/prescription-pad\/(chart|yog|ashtakvarg|dasha|dosha|kp|muhurat|jaimini)$/.test(p)) return "astro";
  return null;
}

/**
 * Keeps the unlocked-feature list live: while the astrologer is working we ask the server every few seconds
 * (and whenever the tab comes back), so a lock / suspend / delete made by the owner takes effect with no refresh.
 */
export function BrandProvider({ value, live, children }: { value: BrandInfo; live?: boolean; children: ReactNode }) {
  const [features, setFeatures] = useState<string[]>(value.features);
  const [signedOut, setSignedOut] = useState(false);
  const path = usePathname() || "";
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => { setFeatures(value.features); }, [value.features]);

  useEffect(() => {
    if (!live || !path.startsWith("/prescription-pad")) return;
    let stop = false;
    const check = async () => {
      if (document.visibilityState === "hidden") return;
      try {
        const r = await fetch("/api/features", { cache: "no-store" });
        if (stop) return;
        if (r.status === 401) { setSignedOut(true); return; }
        if (r.ok) { const d = await r.json(); setFeatures((cur) => (JSON.stringify(cur) === JSON.stringify(d.features) ? cur : d.features)); }
      } catch { /* offline: try again next tick */ }
    };
    timer.current = setInterval(check, POLL_MS);
    const onVis = () => { if (document.visibilityState === "visible") void check(); };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("focus", onVis);
    return () => { stop = true; if (timer.current) clearInterval(timer.current); document.removeEventListener("visibilitychange", onVis); window.removeEventListener("focus", onVis); };
  }, [live, path]);

  const need = featureForPath(path);
  const locked = live && need && !features.includes(need);
  return (
    <BrandContext.Provider value={{ ...value, features }}>
      {children}
      {live && signedOut && (
        <Overlay icon="🔐" title="Session khatam ho gaya" text="Aapka account band kiya gaya hai ya session expire ho gaya hai.">
          <a href="/rx-login" className="rounded-xl bg-[#8d2525] px-5 py-2.5 text-sm font-bold text-white">Login par jayein</a>
        </Overlay>
      )}
      {!signedOut && locked && (
        <Overlay icon="🔒" title="Yeh feature abhi lock kar diya gaya hai" text="Is feature ko aapke plan se hata diya gaya hai. Aapka kaam save hai. Unlock karwane ke liye apne provider ko WhatsApp karein.">
          <a href="/prescription-pad" className="rounded-xl bg-[#8d2525] px-5 py-2.5 text-sm font-bold text-white">← Prescription pad par jayein</a>
        </Overlay>
      )}
    </BrandContext.Provider>
  );
}

function Overlay({ icon, title, text, children }: { icon: string; title: string; text: string; children: ReactNode }) {
  return (
    <div role="alertdialog" aria-modal="true" className="rx-noprint fixed inset-0 z-[500] grid place-items-center bg-[#2a0d0b]/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-3xl bg-white p-7 text-center shadow-2xl">
        <div className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-[#3a1210] text-3xl">{icon}</div>
        <h2 className="mt-4 font-serif text-2xl font-bold text-[#3a1210]">{title}</h2>
        <p className="mt-2 text-sm text-[#6b5446]">{text}</p>
        <div className="mt-5">{children}</div>
      </div>
    </div>
  );
}

export function useBrand(): BrandInfo { return useContext(BrandContext); }
