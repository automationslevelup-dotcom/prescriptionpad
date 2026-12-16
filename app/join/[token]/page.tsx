import type { Metadata } from "next";
import { getTenantById, isPaid, dueAmount } from "@/lib/platform/tenants";
import { rootHostWithPort } from "@/lib/tenant";
import { JoinForm } from "../../components/owner/JoinForm";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Account banayein", robots: { index: false, follow: false } };

function Card({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#faf3e7] px-4 py-10">
      <div className="w-full max-w-md rounded-3xl bg-white p-8 shadow-xl">{children}</div>
    </main>
  );
}

export default async function JoinPage({ params }: { params: Promise<{ token: string }> }) {
  const t = await getTenantById((await params).token);
  if (!t) return <Card><h1 className="text-xl font-extrabold">Link sahi nahi hai</h1><p className="mt-2 text-sm text-slate-600">Kripya jisne aapko yeh link bheja hai unse naya link maangein.</p></Card>;
  if (t.slug) {
    const root = rootHostWithPort();
    return <Card><h1 className="text-xl font-extrabold">Account ban chuka hai ✅</h1><p className="mt-2 text-sm text-slate-600">Aapka login: <b>{t.slug}.{root || "…"}</b></p></Card>;
  }
  if (!isPaid(t)) {
    return <Card><h1 className="text-xl font-extrabold">Payment ka intezaar</h1><p className="mt-2 text-sm text-slate-600">Namaste {t.name} ji, payment confirm hote hi yeh page khul jayega.{dueAmount(t) > 0 ? ` Baaki: ₹${dueAmount(t).toLocaleString("en-IN")}.` : ""} Payment ho chuki ho to hamein screenshot bhej dein.</p></Card>;
  }
  return <Card><JoinForm token={t.id} name={t.name} rootHost={rootHostWithPort()} /></Card>;
}
