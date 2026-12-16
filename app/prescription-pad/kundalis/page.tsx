import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { COOKIE_NAME, verifyToken } from "@/lib/auth";
import { SavedKundalis } from "../../components/prescription/SavedKundalis";

export const metadata: Metadata = {
  title: "Saved Kundalis",
  robots: { index: false, follow: false },
};

export default async function Page() {
  const token = (await cookies()).get(COOKIE_NAME)?.value;
  if (!(await verifyToken(token))) redirect("/rx-login?next=/prescription-pad/kundalis");
  return <SavedKundalis />;
}
