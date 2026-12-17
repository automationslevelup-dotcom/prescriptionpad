import { dueAmount, paidTotal, payState, type TenantRec } from "./tenants";

/** What the owner dashboard is allowed to see — never the password hash. */
export function tenantView(t: TenantRec) {
  const { passHash, ...rest } = t; void passHash;
  return { ...rest, paid: paidTotal(t), due: dueAmount(t), payState: payState(t) };
}
