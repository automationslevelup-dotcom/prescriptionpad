import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  allowedDevOrigins: ["*.localhost"],
  poweredByHeader: false,
  env: { NEXT_PUBLIC_DEMO_MODE: (process.env.DEMO_MODE ?? "true").toLowerCase() !== "false" ? "true" : "false" },
  compiler: {
    removeConsole: process.env.NODE_ENV === "production",
  },
  images: {
    // allow optimizing images stored in Vercel Blob
    remotePatterns: [
      { protocol: "https", hostname: "*.public.blob.vercel-storage.com" },
      { protocol: "https", hostname: "*.blob.vercel-storage.com" },
    ],
  },
};

export default nextConfig;
