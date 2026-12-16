import { NextResponse } from "next/server";
import { requireOwner } from "@/lib/auth";
import { addPayment, deleteInvite, resetPassword, setFeatures, setStatus, updateTenant, type Payment, type Plan } from "@/lib/platform/tenants";
import { tenantView as view } from "@/lib/platform/view";

export const dynamic = "force-dynamic";

/** One endpoint, several owner actions: { action: "payment" | "renew" | "suspend" | "activate" | "resetPassword" | "update" } */
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!(await requireOwner())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await ctx.params;
  let b: Record<string, unknown> = {};
  try { b = await req.json(); } catch { /* ignore */ }
  const action = String(b.action || "");
  let t = null;
  if (action === "payment" || action === "renew") {
    const amount = Math.round(Number(b.amount));
    if (!Number.isFinite(amount) || amount <= 0) return NextResponse.json({ error: "Amount sahi nahi hai" }, { status: 400 });
    const mode = (["upi", "cash", "bank", "other"].includes(String(b.mode)) ? b.mode : "upi") as Payment["mode"];
    t = await addPayment(id, { amount, mode, ref: String(b.ref || ""), renew: action === "renew" });
  } else if (action === "suspend" || action === "activate") {
    t = await setStatus(id, action === "suspend" ? "suspended" : "active");
  } else if (action === "features") {
    t = await setFeatures(id, b.features);
  } else if (action === "resetPassword") {
    const pw = String(b.password || "");
    if (pw.length < 8) return NextResponse.json({ error: "Password kam se kam 8 characters" }, { status: 400 });
    t = await resetPassword(id, pw);
  } else if (action === "update") {
    t = await updateTenant(id, {
      name: b.name as string | undefined, phone: b.phone as string | undefined, plan: b.plan as Plan | undefined,
      amount: b.amount as number | undefined, note: b.note as string | undefined,
      expiresAt: b.expiresAt === undefined ? undefined : (String(b.expiresAt) ? new Date(String(b.expiresAt)).toISOString() : ""),
    });
  } else return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  if (!t) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(view(t));
}

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!(await requireOwner())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const ok = await deleteInvite((await ctx.params).id);
  return ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Sirf woh invite delete ho sakta hai jisne account nahi banaya. Baaki ko Suspend karein." }, { status: 400 });
}
