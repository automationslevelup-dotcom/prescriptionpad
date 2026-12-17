import type { Metadata, Viewport } from "next";

// Public booking pages: fonts load in the browser (same approach as the rest of the app).
const FONT_CSS = "https://fonts.googleapis.com/css2?family=Playfair+Display:wght@500;600;700&family=Poppins:wght@400;500;600;700&display=swap";
const vars = {
  "--font-playfair": "'Playfair Display', Georgia, serif",
  "--font-poppins": "'Poppins', system-ui, -apple-system, 'Segoe UI', sans-serif",
} as React.CSSProperties;

export const metadata: Metadata = { robots: { index: true, follow: true } };
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#8b2222" };

export default function BookLayout({ children }: { children: React.ReactNode }) {
  return (
    <div style={vars} className="min-h-screen bg-[#faf3e7] font-sans">
      <link rel="preconnect" href="https://fonts.googleapis.com" />
      <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
      <link rel="stylesheet" href={FONT_CSS} />
      {children}
    </div>
  );
}
