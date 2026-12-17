import { redirect } from "next/navigation";
import { requireOwner } from "@/lib/auth";
import { rootHostWithPort } from "@/lib/tenant";
import { OwnerDashboard } from "../components/owner/OwnerDashboard";

export const dynamic = "force-dynamic";

export default async function OwnerPage() {
  if (!(await requireOwner())) redirect("/owner/login");
  return <OwnerDashboard rootHost={rootHostWithPort()} />;
}
