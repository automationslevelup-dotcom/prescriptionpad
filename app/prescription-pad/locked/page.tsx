import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { COOKIE_NAME, verifyToken } from "@/lib/auth";
import { allowedFeatures } from "@/lib/featureGuard";
import { FEATURES } from "@/lib/features";
import { DashboardShell } from "../../components/prescription/DashboardShell";

export const metadata: Metadata = { title: "Locked feature", robots: { index: false, follow: false } };

export default async function LockedPage({ searchParams }: { searchParams: Promise<{ f?: string }> }) {
  const token = (await cookies()).get(COOKIE_NAME)?.value;
  if (!(await verifyToken(token))) redirect("/rx-login?next=/prescription-pad/locked");
  const asked = (await searchParams).f;
  const allowed = await allowedFeatures();
  const locked = FEATURES.filter((f) => !allowed.includes(f.key));
  const one = FEATURES.find((f) => f.key === asked);
  return (
    <DashboardShell active="">
      <div className="mx-auto max-w-2xl">
        <div className="rounded-3xl border border-[#ecdcc9] bg-white p-6 shadow-sm sm:p-8">
          <span aria-hidden className="grid h-14 w-14 place-items-center rounded-2xl bg-[#3a1210] text-2xl">🔒</span>
          <h1 className="mt-4 font-serif text-3xl font-bold text-[#3a1210]">{one ? `${one.label} locked hai` : "Locked features"}</h1>
          <p className="mt-2 text-sm text-[#6b5446]">{one ? `${one.hint}.` : ""} Yeh feature aapke current plan me shamil nahi hai. Unlock karwane ke liye jinse yeh software liya hai unhe WhatsApp karein; payment ke turant baad chalu kar diya jayega.</p>
          {locked.length > 0 && (
            <ul className="mt-5 grid gap-2 text-sm sm:grid-cols-2">
              {locked.map((f) => <li key={f.key} className={`rounded-xl px-3 py-2 ${f.key === asked ? "bg-[#fff1d6] font-semibold" : "bg-[#faf3e7]"}`}>🔒 {f.label}<span className="block text-xs font-normal text-[#8a6a58]">{f.hint}</span></li>)}
            </ul>
          )}
          <a href="/prescription-pad" className="mt-6 inline-block rounded-xl bg-[#8d2525] px-5 py-2.5 text-sm font-bold text-white">← Prescription pad par wapas</a>
        </div>
      </div>
    </DashboardShell>
  );
}
