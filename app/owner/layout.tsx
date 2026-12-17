import type { Metadata } from "next";

export const metadata: Metadata = { title: "Owner", robots: { index: false, follow: false } };

export default function OwnerLayout({ children }: { children: React.ReactNode }) {
  return <div className="min-h-screen bg-[#faf3e7] text-[#3b1d12]">{children}</div>;
}
