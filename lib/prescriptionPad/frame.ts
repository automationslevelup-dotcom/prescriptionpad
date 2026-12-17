import { PDFDocument, PDFPage, pushGraphicsState, popGraphicsState, concatTransformationMatrix } from "pdf-lib";
import { CONTENT, REMEDY_BLOCK, PAGE, MM_TO_PT } from "./config";

/**
 * Letterhead content frame. The PDF layout is designed on a "virtual" frame
 * (x 33..195, y 64..bottom, mm). For a client's own letterhead we map that virtual frame onto
 * the real free area of THEIR letterhead with a uniform scale + translate, applied after the
 * letterhead background is drawn (so the background itself is never scaled).
 */
export interface Frame { l: number; r: number; t: number; b: number }
export const NATIVE_FRAME: Frame = { l: 33, r: 195, t: 64, b: 232 };
const VW = 162, VT = 64, VL = 33;
const DEF_BOTTOM = CONTENT.bottomMm;

export const FRAME = { on: false, s: 1, tx: 0, ty: 0 };
/** Compact = single-page prescription (no About page, no report tables / extra chart pages). */
export const COMPACT = { on: false };

const num = (v: unknown, d: number) => (typeof v === "number" && isFinite(v) ? v : d);

export function sanitizeFrame(f: Partial<Frame> | null | undefined): Frame | null {
  if (!f) return null;
  const l = Math.min(60, Math.max(3, num(f.l, 33))), r = Math.min(207, Math.max(120, num(f.r, 195)));
  const t = Math.min(130, Math.max(20, num(f.t, 64))), b = Math.min(290, Math.max(150, num(f.b, 232)));
  if (r - l < 110 || b - t < 100) return null;
  return { l, r, t, b };
}

export function applyFrame(f: Partial<Frame> | null | undefined) {
  const fr = sanitizeFrame(f);
  const H = PAGE.heightMm;
  if (!fr || (fr.l === 33 && fr.r === 195 && fr.t === 64 && fr.b === 232)) {
    FRAME.on = false; FRAME.s = 1; FRAME.tx = 0; FRAME.ty = 0;
    CONTENT.bottomMm = DEF_BOTTOM; REMEDY_BLOCK.bottomLimitMm = DEF_BOTTOM; REMEDY_BLOCK.continuationBottomMm = DEF_BOTTOM;
    return;
  }
  const w = fr.r - fr.l, h = fr.b - fr.t;
  const s = Math.min(1.45, Math.max(0.55, w / VW));
  const tx = fr.l + (w - VW * s) / 2 - VL * s;          // mm
  const ty = H * (1 - s) - fr.t + VT * s;               // mm
  FRAME.on = true; FRAME.s = s; FRAME.tx = tx * MM_TO_PT; FRAME.ty = ty * MM_TO_PT;
  const vb = Math.max(VT + 70, VT + h / s);
  CONTENT.bottomMm = vb; REMEDY_BLOCK.bottomLimitMm = vb; REMEDY_BLOCK.continuationBottomMm = vb;
}

const marked = new WeakSet<PDFPage>();
/** Call right after drawing the letterhead background of a page. */
export function beginFrame(page: PDFPage) {
  if (!FRAME.on) return;
  page.pushOperators(pushGraphicsState(), concatTransformationMatrix(FRAME.s, 0, 0, FRAME.s, FRAME.tx, FRAME.ty));
  marked.add(page);
}
/** Call once before doc.save(). */
export function endFrames(doc: PDFDocument) {
  for (const p of doc.getPages()) if (marked.has(p)) { p.pushOperators(popGraphicsState()); marked.delete(p); }
}
