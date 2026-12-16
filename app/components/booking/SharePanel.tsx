"use client";

import { useEffect, useRef, useState } from "react";
import { inr } from "@/lib/booking/core";
import { btnGhost, btnPrimary } from "./ui";

interface Props { url: string; name: string; photo: string; services: { name: string; price: number; durationMin: number }[] }

const W = 1080;
const H = 1920;

function loadImg(src: string): Promise<HTMLImageElement | null> {
  return new Promise((res) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = () => res(null);
    i.src = src;
  });
}

function fit(ctx: CanvasRenderingContext2D, text: string, maxW: number, size: number, weight: string, family: string) {
  let s = size;
  do { ctx.font = `${weight} ${s}px ${family}`; s -= 2; } while (ctx.measureText(text).width > maxW && s > 28);
}

async function drawStory(canvas: HTMLCanvasElement, p: Props, qrDataUrl: string) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  canvas.width = W; canvas.height = H;
  const serif = "'Playfair Display', Georgia, 'Times New Roman', serif";
  const sans = "'Poppins', system-ui, -apple-system, 'Segoe UI', sans-serif";

  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, "#3a1210"); g.addColorStop(1, "#8b2222");
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = "#deb35a"; ctx.lineWidth = 6; ctx.strokeRect(48, 48, W - 96, H - 96);
  ctx.strokeStyle = "rgba(222,179,90,.35)"; ctx.lineWidth = 2; ctx.strokeRect(70, 70, W - 140, H - 140);

  ctx.textAlign = "center"; ctx.fillStyle = "#deb35a";
  ctx.font = `600 34px ${sans}`;
  ctx.fillText("✦  BOOK YOUR CONSULTATION  ✦", W / 2, 190);

  // photo
  const cx = W / 2, cy = 470, r = 200;
  ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.closePath(); ctx.clip();
  const img = p.photo ? await loadImg(p.photo) : null;
  if (img) {
    const s = Math.max((r * 2) / img.width, (r * 2) / img.height);
    ctx.drawImage(img, cx - (img.width * s) / 2, cy - (img.height * s) / 2, img.width * s, img.height * s);
  } else {
    ctx.fillStyle = "#deb35a"; ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    ctx.fillStyle = "#3a1210"; ctx.font = `700 150px ${serif}`; ctx.textBaseline = "middle";
    ctx.fillText((p.name.trim()[0] || "✦").toUpperCase(), cx, cy + 8); ctx.textBaseline = "alphabetic";
  }
  ctx.restore();
  ctx.beginPath(); ctx.arc(cx, cy, r + 10, 0, Math.PI * 2); ctx.strokeStyle = "#deb35a"; ctx.lineWidth = 8; ctx.stroke();

  ctx.fillStyle = "#fff"; fit(ctx, p.name || "Your Name", 880, 92, "600", serif);
  ctx.fillText(p.name || "Your Name", W / 2, 790);

  // services
  ctx.fillStyle = "#f6e9dc";
  p.services.slice(0, 3).forEach((s, i) => {
    const line = `${s.name}  ·  ${s.durationMin} min  ·  ${s.price ? inr(s.price) : "Free"}`;
    fit(ctx, line, 860, 40, "500", sans);
    ctx.fillText(line, W / 2, 880 + i * 64);
  });

  // QR panel
  const qr = await loadImg(qrDataUrl);
  const pw = 560, px = (W - pw) / 2, py = 1090;
  ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.roundRect(px, py, pw, pw + 110, 36); ctx.fill();
  if (qr) ctx.drawImage(qr, px + 36, py + 36, pw - 72, pw - 72);
  ctx.fillStyle = "#3a1210"; ctx.font = `600 36px ${sans}`;
  ctx.fillText("Scan to book", W / 2, py + pw + 30);
  ctx.fillStyle = "#8b2222"; fit(ctx, p.url.replace(/^https?:\/\//, ""), pw - 60, 30, "500", sans);
  ctx.fillText(p.url.replace(/^https?:\/\//, ""), W / 2, py + pw + 78);

  ctx.fillStyle = "#deb35a"; ctx.font = `500 34px ${sans}`;
  ctx.fillText("Pick a slot  ·  Pay by UPI / Card  ·  Instant confirmation", W / 2, 1830);
}

export function SharePanel(p: Props) {
  const [qr, setQr] = useState("");
  const [copied, setCopied] = useState(false);
  const [note, setNote] = useState("");
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let alive = true;
    import("qrcode").then((Q) => Q.toDataURL(p.url, { margin: 1, width: 640, errorCorrectionLevel: "M", color: { dark: "#3a1210", light: "#ffffff" } }))
      .then((d) => { if (alive) setQr(d); }).catch(() => {});
    return () => { alive = false; };
  }, [p.url]);

  useEffect(() => {
    if (qr && canvas.current) void drawStory(canvas.current, p, qr);
    // redraw when anything on the card changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qr, p.url, p.name, p.photo, JSON.stringify(p.services)]);

  const msg = `🙏 Book a consultation with ${p.name}\n${p.services.slice(0, 3).map((s) => `• ${s.name} (${s.durationMin} min) — ${s.price ? inr(s.price) : "Free"}`).join("\n")}\n\nPick a slot & pay online:\n${p.url}`;

  async function copy() {
    try { await navigator.clipboard.writeText(p.url); setCopied(true); setTimeout(() => setCopied(false), 1800); }
    catch { window.prompt("Copy your link:", p.url); }
  }
  function blob(c: HTMLCanvasElement, type = "image/png"): Promise<Blob | null> { return new Promise((r) => c.toBlob(r, type)); }
  async function downloadStory() {
    if (!canvas.current) return;
    const b = await blob(canvas.current);
    if (!b) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(b); a.download = "booking-story.png"; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    setNote("Saved. In Instagram: add it to your Story, then tap the sticker icon → Link → paste your copied link.");
    void copy();
  }
  async function shareStory() {
    if (!canvas.current) return;
    const b = await blob(canvas.current);
    if (!b) return;
    const file = new File([b], "booking-story.png", { type: "image/png" });
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], text: p.url }); return; } catch { /* cancelled */ }
    }
    void downloadStory();
  }
  async function downloadQr() {
    if (!qr) return;
    const a = document.createElement("a");
    a.href = qr; a.download = "booking-qr.png"; a.click();
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_300px]">
      <div className="space-y-4">
        <div className="rounded-2xl border border-[#e4d2b4] bg-white p-4">
          <p className="text-[12px] font-semibold uppercase tracking-wider text-[#3b1d12]/60">Your booking link</p>
          <p className="mt-1 break-all font-mono text-[14px] text-[#8b2222]">{p.url}</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button className={btnPrimary} onClick={copy}>{copied ? "Copied ✓" : "Copy link"}</button>
            <a className={`${btnGhost} !py-3.5 !text-[15px]`} href={`https://wa.me/?text=${encodeURIComponent(msg)}`} target="_blank" rel="noreferrer">WhatsApp</a>
          </div>
        </div>

        <div className="flex items-center gap-4 rounded-2xl border border-[#e4d2b4] bg-white p-4">
          {qr ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={qr} alt={`QR code for ${p.url}`} width={120} height={120} className="rounded-lg border border-[#e4d2b4]" /> : <div className="h-[120px] w-[120px] animate-pulse rounded-lg bg-[#f3e6cb]" />}
          <div className="space-y-2">
            <p className="text-[14px] font-semibold">QR code</p>
            <p className="text-[13px] text-[#3b1d12]/65">Print it on your visiting card or shop board.</p>
            <button className={btnGhost} onClick={downloadQr} disabled={!qr}>Download QR</button>
          </div>
        </div>

        <div className="rounded-2xl border border-[#e4d2b4] bg-white p-4">
          <p className="text-[14px] font-semibold">Instagram story card</p>
          <p className="mt-1 text-[13px] text-[#3b1d12]/65">1080×1920 image with your photo, services and QR.</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button className={btnPrimary} onClick={shareStory} disabled={!qr}>Share story</button>
            <button className={btnGhost} onClick={downloadStory} disabled={!qr}>Download PNG</button>
          </div>
          {note && <p className="mt-3 rounded-lg bg-[#fff8e8] p-2.5 text-[13px] text-[#5a3a1c]">{note}</p>}
        </div>
      </div>

      <div className="mx-auto w-full max-w-[260px] lg:max-w-none">
        <canvas ref={canvas} aria-label="Instagram story preview" className="w-full rounded-2xl border border-[#e4d2b4] shadow-lg" style={{ aspectRatio: "9 / 16" }} />
      </div>
    </div>
  );
}
