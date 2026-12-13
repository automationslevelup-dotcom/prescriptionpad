// Fonts load in the browser (not at build time), so the build never depends on Google Fonts.
const FONT_CSS = "https://fonts.googleapis.com/css2?family=Playfair+Display:wght@500;600;700&family=Poppins:wght@400;500;600;700&display=swap";
const vars = {
  "--font-playfair": "'Playfair Display', Georgia, serif",
  "--font-poppins": "'Poppins', system-ui, -apple-system, 'Segoe UI', sans-serif",
} as React.CSSProperties;

export default function SectionLayout({ children }: { children: React.ReactNode }) {
  return (
    <div style={vars} className="font-sans">
      <link rel="preconnect" href="https://fonts.googleapis.com" />
      <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
      <link rel="stylesheet" href={FONT_CSS} />
      {children}
    </div>
  );
}
