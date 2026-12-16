import { NextResponse } from "next/server";
import { redirect } from "next/navigation";
import { currentTenant } from "./tenant";
import { getTenantBySlug } from "./platform/tenants";
import { ALL_FEATURES, cleanFeatures, type FeatureKey } from "./features";

/** Features the current site may use. The root (single-astrologer) site and accounts without a setting get everything. */
export async function allowedFeatures(): Promise<FeatureKey[]> {
  const slug = await currentTenant();
  if (!slug) return ALL_FEATURES;
  const t = await getTenantBySlug(slug);
  return t?.features ? cleanFeatures(t.features) : ALL_FEATURES;
}

/** Any one of `keys` is enough. */
export async function hasFeature(...keys: FeatureKey[]): Promise<boolean> {
  const a = await allowedFeatures();
  return keys.some((k) => a.includes(k));
}

/** For server pages: send to the "locked" screen. */
export async function requireFeaturePage(...keys: FeatureKey[]): Promise<void> {
  if (!(await hasFeature(...keys))) redirect(`/prescription-pad/locked?f=${keys[0]}`);
}

/** For API routes: a 403 response, or null when allowed. */
export async function featureDenied(...keys: FeatureKey[]): Promise<NextResponse | null> {
  return (await hasFeature(...keys)) ? null : NextResponse.json({ error: "Yeh feature aapke plan me locked hai." , locked: keys[0] }, { status: 403 });
}
