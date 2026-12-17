export const card = "rounded-2xl bg-white p-5 shadow-[0_10px_30px_-18px_rgba(59,29,18,0.35)]";
export const outline = "rounded-xl border border-[#e3c48a] bg-[#fdfaf4] px-4 py-2 text-sm font-semibold hover:bg-[#fdf1d8] disabled:opacity-50";
export const gold = "rounded-xl bg-[#d99a2b] px-4 py-2 text-sm font-bold text-[#2b1408] hover:bg-[#e5aa40] disabled:opacity-60";
export const input = "w-full rounded-xl border border-[#e7d6c0] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#c8902c]";
export const fmtDay = (d: string, o: Intl.DateTimeFormatOptions) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { ...o, timeZone: "UTC" });
