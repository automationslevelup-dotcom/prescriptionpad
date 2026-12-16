"use client";

import type { ReactNode } from "react";

export const INK = "#3b1d12";
export const field = "w-full rounded-xl border border-[#e4d2b4] bg-white px-3.5 py-3 text-[15px] text-[#3b1d12] placeholder:text-[#3b1d12]/35 outline-none focus:border-[#8b2222] focus:ring-2 focus:ring-[#8b2222]/15";
export const btnPrimary = "inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#8b2222] px-5 py-3.5 text-[15px] font-semibold text-white shadow-sm transition hover:bg-[#741b1b] active:scale-[.99] disabled:cursor-not-allowed disabled:opacity-50";
export const btnGhost = "inline-flex whitespace-nowrap items-center justify-center gap-2 rounded-xl border border-[#e4d2b4] bg-white px-4 py-2.5 text-sm font-semibold text-[#3b1d12] transition hover:bg-[#fbf3e3] disabled:opacity-50";

export function Label({ children, hint }: { children: ReactNode; hint?: string }) {
  return (
    <span className="mb-1.5 block text-[12px] font-semibold uppercase tracking-wider text-[#3b1d12]/70">
      {children}
      {hint && <span className="ml-1.5 font-normal normal-case tracking-normal text-[#3b1d12]/50">{hint}</span>}
    </span>
  );
}

export function Avatar({ src, name, size = 72 }: { src: string; name: string; size?: number }) {
  const initials = name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "").join("") || "✦";
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={name} width={size} height={size} style={{ width: size, height: size }} className="rounded-full border-2 border-[#deb35a] object-cover" />
  ) : (
    <span style={{ width: size, height: size }} className="grid place-items-center rounded-full border-2 border-[#deb35a] bg-[#8b2222] font-serif text-xl text-white">{initials}</span>
  );
}

export function Notice({ tone = "info", children }: { tone?: "info" | "error" | "ok"; children: ReactNode }) {
  const c = tone === "error" ? "border-red-200 bg-red-50 text-red-800" : tone === "ok" ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-[#e8d7b5] bg-[#fff8e8] text-[#5a3a1c]";
  return <p role={tone === "error" ? "alert" : undefined} className={`rounded-xl border px-3.5 py-2.5 text-[13.5px] leading-snug ${c}`}>{children}</p>;
}

export async function api<T = Record<string, unknown>>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { cache: "no-store", ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) } });
  } catch {
    throw Object.assign(new Error("No internet connection. Please try again."), { code: "NETWORK" });
  }
  const data = (await res.json().catch(() => ({}))) as T & { error?: string; code?: string };
  if (!res.ok) throw Object.assign(new Error(data.error || `Request failed (${res.status})`), { code: data.code, status: res.status });
  return data;
}
export const errMsg = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong.");
export const errCode = (e: unknown) => (e as { code?: string })?.code;
