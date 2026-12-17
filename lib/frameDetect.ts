import type { Frame } from "./prescriptionPad/frame";

/** Find the free (empty) writing area of a letterhead image. Browser only. Faint watermarks are ignored. */
export async function detectFrame(blob: Blob): Promise<Frame> {
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error("img")); i.src = url; });
    const W = 420, H = 594, K = 2; // 2 px per mm
    const c = document.createElement("canvas"); c.width = W; c.height = H;
    const g = c.getContext("2d", { willReadFrequently: true })!;
    g.fillStyle = "#fff"; g.fillRect(0, 0, W, H); g.drawImage(img, 0, 0, W, H);
    const d = g.getImageData(0, 0, W, H).data;
    const ink = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) {
      const r = d[i * 4], gg = d[i * 4 + 1], b = d[i * 4 + 2];
      ink[i] = Math.min(r, gg, b) < 150 ? 1 : 0; // strong colour / dark only → watermark & paper tint ignored
    }
    const rowInk = new Float32Array(H);
    for (let y = 0; y < H; y++) { let n = 0; for (let x = 0; x < W; x++) n += ink[y * W + x]; rowInk[y] = n / W; }
    const isRow = (y: number) => rowInk[y] > 0.004;
    const gap = 14 * K;
    // header: contiguous ink clusters starting in the top 40%
    let headEnd = 0, last = -1;
    for (let y = 0; y < H * 0.45; y++) if (isRow(y)) { if (last < 0 || y - last <= gap) headEnd = y; else break; last = y; }
    // footer: clusters ending in the bottom 35%
    let footStart = H, lastF = -1;
    for (let y = H - 1; y > H * 0.62; y--) if (isRow(y)) { if (lastF < 0 || lastF - y <= gap) footStart = y; else break; lastF = y; }
    // a long horizontal rule (>45% of the width) marks the header/footer edge even after a big gap
    for (let y = 0; y < H * 0.45; y++) if (rowInk[y] > 0.45) headEnd = Math.max(headEnd, y);
    for (let y = H - 1; y > H * 0.62; y--) if (rowInk[y] > 0.45) footStart = Math.min(footStart, y);
    let t = headEnd ? headEnd / K + 5 : 64;
    let b = footStart < H ? footStart / K - 4 : 280;
    t = Math.min(130, Math.max(20, t)); b = Math.min(290, Math.max(150, b));
    if (b - t < 110) { t = Math.min(t, 64); b = Math.max(b, t + 120); }
    // side margins from ink columns inside the writing band
    const y0 = Math.floor(t * K), y1 = Math.floor(b * K);
    const colInk = (x: number) => { let n = 0; for (let y = y0; y < y1; y++) n += ink[y * W + x]; return n / Math.max(1, y1 - y0); };
    let l = 8, r = 202;
    for (let x = 0; x < W * 0.3; x++) if (colInk(x) > 0.08) l = Math.max(l, x / K + 5);
    for (let x = W - 1; x > W * 0.7; x--) if (colInk(x) > 0.08) r = Math.min(r, x / K - 5);
    l = Math.min(60, Math.max(5, l)); r = Math.min(207, Math.max(150, r));
    return { l: Math.round(l), r: Math.round(r), t: Math.round(t), b: Math.round(b) };
  } finally { URL.revokeObjectURL(url); }
}
