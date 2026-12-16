/**
 * Features the owner can lock / unlock per astrologer. Everything not listed here
 * (prescription pad, saved kundalis, client records, remedies/settings, branding)
 * is always available to every paid astrologer.
 */
export const FEATURES = [
  { key: "milan", label: "Kundali Milan", hint: "Guna milan report" },
  { key: "birth", label: "Child Birth Kundali", hint: "Bal janm kundali report" },
  { key: "astro", label: "Astro Tools", hint: "Chart, Yog, Ashtakvarg, Dasha, Dosha, KP" },
  { key: "advanced", label: "Advanced Astro", hint: "Chalit, Lal Kitab, analysis" },
  { key: "clientHub", label: "Clients (CRM)", hint: "Client list, bookings, follow-ups" },
  { key: "calendar", label: "Calendar", hint: "Booking calendar and slots" },
  { key: "booking", label: "Booking Page", hint: "Public booking link + payments" },
  { key: "earnings", label: "Earnings", hint: "Fees, invoices, income report" },
] as const;

export type FeatureKey = (typeof FEATURES)[number]["key"];
export const ALL_FEATURES: FeatureKey[] = FEATURES.map((f) => f.key);

export const PRESETS: { key: string; label: string; features: FeatureKey[] }[] = [
  { key: "basic", label: "Basic (sirf prescription)", features: [] },
  { key: "standard", label: "Standard", features: ["milan", "birth", "astro", "clientHub"] },
  { key: "pro", label: "Pro (sab unlocked)", features: ALL_FEATURES },
];

export const featureLabel = (k: string) => FEATURES.find((f) => f.key === k)?.label ?? k;
export const cleanFeatures = (v: unknown): FeatureKey[] =>
  Array.isArray(v) ? ALL_FEATURES.filter((k) => v.includes(k)) : ALL_FEATURES;
