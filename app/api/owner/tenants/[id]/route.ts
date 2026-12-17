import { NextResponse } from "next/server";
import { requireOwner } from "@/lib/auth";
import { wipeTenantData } from "@/lib/tenantData";
import { addPayment, deleteInvite, getTenantById, removeTenantRecord, resetPassword, setFeatures, setStatus, updateTenant, type Payment, type Plan } from "@/lib/platform/tenants";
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

/** DELETE ?confirm=<name> removes the account AND all its data for good. Without ?confirm only an un-used invite is removed. */
export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!(await requireOwner())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await ctx.params;
  const confirm = new URL(req.url).searchParams.get("confirm");
  const t = await getTenantById(id);
  if (!t) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!t.slug) {
    const ok = await deleteInvite(id);
    return ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Delete nahi hua" }, { status: 400 });
  }
  if (!confirm || confirm.trim().toLowerCase() !== t.name.trim().toLowerCase()) {
    return NextResponse.json({ error: "Confirm ke liye astrologer ka poora naam likhna zaroori hai." }, { status: 400 });
  }
  try {
    await wipeTenantData(t.slug); // data first: if this fails the account stays and can be retried
    await removeTenantRecord(id);
  } catch (e) {
    console.error("[owner] delete failed:", e);
    const why = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: `Data delete nahi ho paya: ${why}`, detail: why }, { status: 500 });
  }
  return NextResponse.json({ ok: true, deleted: t.slug });
}
