/**
 * Browser-only: draws an A4 letterhead (1055 × 1491 px) on a canvas from the astrologer's
 * details, laid out so the prescription content lands in the clear middle area.
 * Also helpers to turn any uploaded picture into the exact JPEG / PNG the PDF engine needs.
 */
export const LH_W = 1055;
export const LH_H = 1491;
/** Where prescription content is printed (fractions of the page) — the guide overlay uses these. */
export const SAFE = { left: 33 / 210, right: 195 / 210, top: 64 / 297, bottom: 250 / 297 };

export type ThemeKey = "maroon" | "navy" | "green" | "saffron";
export const THEMES: Record<ThemeKey, { label: string; band: string; accent: string; ink: string; strip: string }> = {
  maroon: { label: "Maroon + Gold", band: "#6e0d17", accent: "#d4a53a", ink: "#fbe9c6", strip: "#faefd9" },
  navy: { label: "Navy + Gold", band: "#12294d", accent: "#d4a53a", ink: "#f3e7c9", strip: "#eef1f7" },
  green: { label: "Green + Gold", band: "#124a36", accent: "#d9b24a", ink: "#f6edcf", strip: "#edf4ee" },
  saffron: { label: "Saffron + Brown", band: "#b3430e", accent: "#f2c35f", ink: "#fff1d6", strip: "#fdf0dc" },
};

export interface LetterheadSpec {
  theme: ThemeKey;
  name: string;
  subtitle: string;
  contact: string;   // e.g. "+91 98765 43210  |  name@email.com"
  line1: string;     // footer line 1 (timings)
  line2: string;     // footer line 2 (services)
  line3: string;     // footer line 3 (address / website)
  sideStrip: boolean; // पंचतत्व strip on the left
}

const FONT = "LHNoto";
let fontReady: Promise<void> | null = null;
async function loadFont() {
  if (!fontReady) {
    fontReady = (async () => {
      try {
        const f = new FontFace(FONT, "url(/fonts/NotoSansDevanagari.ttf)");
        await f.load();
        document.fonts.add(f);
      } catch { /* fall back to system font */ }
    })();
  }
  return fontReady;
}

function fit(ctx: CanvasRenderingContext2D, text: string, maxW: number, size: number, min: number, weight = "400") {
  let s = size;
  for (; s > min; s -= 1) {
    ctx.font = `${weight} ${s}px ${FONT}, "Noto Sans", sans-serif`;
    if (ctx.measureText(text).width <= maxW) break;
  }
  ctx.font = `${weight} ${s}px ${FONT}, "Noto Sans", sans-serif`;
}

function star(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (Math.PI / 4) * i - Math.PI / 2, rr = i % 2 === 0 ? r : r * 0.28;
    ctx[i ? "lineTo" : "moveTo"](cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
  }
  ctx.closePath(); ctx.fill();
}

export async function drawLetterhead(canvas: HTMLCanvasElement, s: LetterheadSpec) {
  await loadFont();
  canvas.width = LH_W; canvas.height = LH_H;
  const ctx = canvas.getContext("2d")!;
  const T = THEMES[s.theme];
  const HEAD = 315, FOOT = 1257;
  ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";

  ctx.fillStyle = "#fffdf6"; ctx.fillRect(0, 0, LH_W, LH_H);
  // side strip
  if (s.sideStrip) {
    ctx.fillStyle = T.strip; ctx.fillRect(0, HEAD, 140, FOOT - HEAD);
    ctx.fillStyle = T.accent; ctx.fillRect(139, HEAD, 3, FOOT - HEAD);
    const els: [string, string][] = [["भूमि", "#7a4e24"], ["जल", "#2a6fa6"], ["अग्नि", "#c0391b"], ["वायु", "#5a8f6a"], ["आकाश", "#6b3fa0"]];
    els.forEach(([t, c], i) => {
      const y = 453 + i * 164.25;
      ctx.lineWidth = 4; ctx.strokeStyle = c; ctx.beginPath(); ctx.arc(70, y, 45, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = c; fit(ctx, t, 70, 24, 14); ctx.fillText(t, 70, y + 8);
    });
  }
  // faint ॐ watermark
  ctx.fillStyle = "rgba(212,165,58,0.10)"; ctx.font = `400 520px ${FONT}, sans-serif`; ctx.fillText("ॐ", s.sideStrip ? 600 : 528, 880);

  // header band
  ctx.fillStyle = T.band; ctx.fillRect(0, 0, LH_W, HEAD);
  ctx.fillStyle = T.accent; ctx.fillRect(0, HEAD - 4, LH_W, 8); star(ctx, LH_W / 2, 52, 26);
  ctx.fillStyle = "#ffffff"; fit(ctx, s.name || "Your Name", 900, 84, 40, "500"); ctx.fillText(s.name || "Your Name", LH_W / 2, 150);
  ctx.fillStyle = T.ink; fit(ctx, s.subtitle, 900, 29, 16); ctx.fillText(s.subtitle, LH_W / 2, 208);
  fit(ctx, s.contact, 900, 27, 15); ctx.fillText(s.contact, LH_W / 2, 262);

  // footer band
  ctx.fillStyle = T.band; ctx.fillRect(0, FOOT, LH_W, LH_H - FOOT);
  ctx.fillStyle = T.accent; ctx.fillRect(0, FOOT - 3, LH_W, 8);
  const lines = [s.line1, s.line2, s.line3].filter((l) => l.trim());
  const rows = [1305, 1360, 1415];
  lines.forEach((l, i) => {
    ctx.fillStyle = i === lines.length - 1 && lines.length > 1 ? T.accent : T.ink;
    fit(ctx, l, 940, i === 0 ? 30 : 27, 15); ctx.fillText(l, LH_W / 2, rows[i + (3 - lines.length > 0 ? 3 - lines.length : 0)] ?? rows[i]);
  });
}

/* ---------- picture → exact format the PDF engine needs ---------- */
function loadImg(file: Blob): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const u = URL.createObjectURL(file); const i = new Image();
    i.onload = () => { URL.revokeObjectURL(u); res(i); };
    i.onerror = () => { URL.revokeObjectURL(u); rej(new Error("Yeh image khul nahi paayi. JPG ya PNG try karein.")); };
    i.src = u;
  });
}
const toBlob = (c: HTMLCanvasElement, type: string, q?: number) =>
  new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("Image convert nahi hui"))), type, q));

/** Cover-fit into w×h (centre crop). Returns the blob and how much of the picture was cropped away (0–1). */
export async function toJpeg(file: Blob, w: number, h: number, q = 0.92): Promise<{ blob: Blob; aspectOff: number }> {
  const img = await loadImg(file);
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, w, h); // JPEG has no transparency
  const k = Math.max(w / img.width, h / img.height);
  const dw = img.width * k, dh = img.height * k;
  ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
  const aspectOff = Math.abs(img.width / img.height - w / h) / (w / h);
  return { blob: await toBlob(c, "image/jpeg", q), aspectOff };
}
export async function canvasToJpeg(c: HTMLCanvasElement, q = 0.92) { return toBlob(c, "image/jpeg", q); }

/** Signature: keep transparency, max 700 px wide. */
export async function toPng(file: Blob, maxW = 700): Promise<Blob> {
  const img = await loadImg(file);
  const k = Math.min(1, maxW / img.width);
  const c = document.createElement("canvas"); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  return toBlob(c, "image/png");
}
