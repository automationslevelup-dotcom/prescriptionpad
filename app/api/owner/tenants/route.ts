import { NextResponse } from "next/server";
import { requireOwner } from "@/lib/auth";
import { createInvite, listTenants, summarize, type Plan } from "@/lib/platform/tenants";
import { tenantView as view } from "@/lib/platform/view";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await requireOwner())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const items = await listTenants();
  return NextResponse.json({ stats: summarize(items), items: items.map(view) });
}

export async function POST(req: Request) {
  if (!(await requireOwner())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  let b: Record<string, unknown> = {};
  try { b = await req.json(); } catch { /* ignore */ }
  const name = String(b.name || "").trim();
  if (!name) return NextResponse.json({ error: "Naam zaroori hai" }, { status: 400 });
  const plan = (["monthly", "yearly", "custom"].includes(String(b.plan)) ? b.plan : "monthly") as Plan;
  const amount = Number(b.amount);
  if (!Number.isFinite(amount) || amount < 0) return NextResponse.json({ error: "Amount sahi nahi hai" }, { status: 400 });
  const paid = Math.max(0, Number(b.paid) || 0);
  const t = await createInvite({ name, phone: String(b.phone || ""), plan, amount, note: String(b.note || ""), paid, ref: String(b.ref || ""), features: Array.isArray(b.features) ? (b.features as never) : undefined });
  return NextResponse.json(view(t));
}
