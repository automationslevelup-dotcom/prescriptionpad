"use client";

// pdf-lib / @pdf-lib/fontkit ship transpiled async code that references the
// global `regeneratorRuntime`; importing this polyfill defines it.
import { brandingReady } from "./branding";
import "regenerator-runtime/runtime";

/**
 * Prescription Pad PDF generator (millimetre-accurate, A4).
 *
 * Every PDF (Save / Print / Share / WhatsApp) is a COMPLETE page: the Jyotish Studio
 * letterhead is drawn as the background of every page, and the patient box, the
 * full Kundali square (grid + houses + planets), the dasha panel, remedies,
 * anushthan, gemstones and notes are all drawn on top. Nothing depends on a
 * pre-printed pad any more, so Print and Save give the identical result.
 *
 * All coordinates come from ./config.ts (mm). Nothing is hardcoded here.
 */

import { PDFDocument, rgb, type PDFFont, type PDFImage, type PDFPage } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { loadAsset, makeMeasure, drawTextPt, drawBanner, FONT_URL, type Measure } from "./pdfUtil";
import { drawCoverPage } from "./coverPage";
import { beginFrame, endFrames, COMPACT } from "./frame";
export { preloadPdfAssets } from "./pdfUtil";
import {
  PAGE,
  CONTENT,
  BANNER,
  ABOUT_PAGE,
  CALIBRATION,
  KUNDALI_GRID,
  KUNDALI_PLANET,
  KUNDALI_HOUSE_NUMBER,
  HOUSE_CENTERS,
  DASHA_ORDER,
  SIGNATURE,
  ANUSHTHAN_PRINT_LIMIT,
  REMEDY_BLOCK,
  GEMSTONE_BLOCK,
  ANUSHTHAN_TABLE,
  SECTION_HEADING_COLOR,
  ACCENT,
  NOTES_FIELD,
  PLANET_COLORS,
  DEFAULT_TEXT_COLOR,
  STONE_HI,
  METAL_HI,
  FINGER_HI,
  DAY_HI,
  MM_TO_PT,
  type PdfMode,
} from "./config";

const mm = (v: number) => v * MM_TO_PT;
const T_MAROON = ACCENT; // live object: follows the astrologer's accent colour
const T_HEAD = ACCENT; // live object: follows the astrologer's accent colour
const T_BORDER = { r: 0.8, g: 0.68, b: 0.42 };
const T_ROW_A = { r: 1, g: 0.975, b: 0.9 };
const T_ROW_B = { r: 0.99, g: 0.93, b: 0.8 };
const T_LABEL = { r: 1, g: 0.93, b: 0.72 };
const T_CURRENT = { r: 0.98, g: 0.84, b: 0.8 };

export type PdfPlanet = { name: string; abbr: string; house: number; degree: number; retro?: boolean };
export type PdfRemedyRow = { planet: string; remedyLines: string[]; notes: string };
export type PdfGemRow = { planet: string; stone: string; weight: string; metal: string; finger: string; day: string; rudraksha?: string; price?: string };
export type PdfSection = { id: string; title: string; enabled: boolean; col1?: string; col2?: string; col3?: string };
export type PdfAnushthanRow = { title: string; purpose: string; dakshina: string };

export interface SelectedGemstonePayload {
  gemstoneId: string;
  gemstoneName: string;
  selectedWeight: string;
  selectedPrice: number;
  quality?: string;
}

export type PdfPlanetRow = { name: string; sign: string; degree: string; nakshatra: string; house: number | string };
export type PdfChart = { title: string; ascSign: number; planets: PdfPlanet[] };
export type PdfDashaRow = { lord: string; from: string; to: string; years: number; current: boolean };

export interface PrescriptionPdfData {
  /** Lagna / Moon sign / nakshatra shown in the client-details table. */
  lagna?: string;
  moonSign?: string;
  nakshatra?: string;
  /** Planetary positions table (Ascendant row first). */
  planetTable?: PdfPlanetRow[];
  /** Charts drawn two per row: D1, D9, then any extra vargas the astrologer ticked. */
  charts?: PdfChart[];
  /** Full Vimshottari Mahadasha table. */
  dashaTable?: PdfDashaRow[];
  patientName: string;
  mobile: string;
  gender: string;
  dob: string; // DD/MM/YYYY
  tob: string;
  place: string;
  date: string; // DD/MM/YYYY
  astrologer: string;
  mahadasha: string;
  antardasha: string;
  pratyantar: string;
  dosha: string;
  yog: string;
  /** Planets to place inside the pad's pre-printed Kundali box (no grid is drawn). */
  planets: PdfPlanet[];
  /** Ascendant (Lagna) rashi index (0=Mesha..11=Meena), from the SAME computeKundli()
   *  result shown on screen. House-1 always shows this rashi's own number, and the
   *  rest follow in order — matching the on-screen chart exactly (never recalculated
   *  separately here). Falls back to 0 (Mesha) only for legacy callers that omit it. */
  ascRashi?: number;
  remedyRows: PdfRemedyRow[];
  gemRows: PdfGemRow[];
  /** Admin-defined gemstone selected via RemedyPicker */
  selectedGemstone?: SelectedGemstonePayload;
  /** Admin-defined section order + on/off (both digital & print). Falls back to
   *  anushthan → remedies → gemstones when not provided. */
  sections?: PdfSection[];
  anushthanRows?: PdfAnushthanRow[];
  /** Editable patient-block labels keyed by their padLabels key (falls back to
   *  the built-in Hindi default when absent). */
  labels?: Record<string, string>;
  notes: string;
}

/** top-left mm -> pdf-lib bottom-left pt, applying print-mode calibration. */
function pt(xMm: number, yMm: number, mode: PdfMode) {
  const ox = mode === "print" ? CALIBRATION.offsetXMm : 0;
  const oy = mode === "print" ? CALIBRATION.offsetYMm : 0;
  return { x: mm(xMm + ox), y: mm(PAGE.heightMm - (yMm + oy)) };
}

function drawText(
  page: PDFPage,
  font: PDFFont,
  text: string,
  xMm: number,
  yMm: number,
  mode: PdfMode,
  opts: { size?: number; color?: { r: number; g: number; b: number } } = {}
) {
  if (!text) return;
  const { x, y } = pt(xMm, yMm, mode);
  // synthetic bold in ONE pass (was 3 full draws = 3x slower and 3x the file size)
  drawTextPt(page, font, text, x, y, opts.size ?? 9, opts.color ?? DEFAULT_TEXT_COLOR);
}

/** Draw text shrinking the font (down to minSize) so it never spills past maxWidthMm. */
function drawTextFit(
  page: PDFPage, font: PDFFont, m: Measure, text: string, xMm: number, yMm: number, maxWidthMm: number,
  mode: PdfMode, maxSize: number, minSize: number, color?: { r: number; g: number; b: number }
) {
  if (!text) return;
  drawText(page, font, text, xMm, yMm, mode, { size: m.fitSize(text, maxWidthMm, maxSize, minSize), color });
}

export async function generatePrescriptionPdf(data: PrescriptionPdfData, mode: PdfMode): Promise<Blob> {
  await brandingReady();
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);

  // Devanagari-capable font (Helvetica cannot encode Hindi and would throw).
  const [fontBytes, bgBytes] = await Promise.all([loadAsset(FONT_URL), loadAsset(PAGE.backgroundImagePath)]);
  if (!fontBytes) throw new Error("Devanagari font (/fonts/NotoSansDevanagari.ttf) load nahi ho paya. Internet check karein.");
  const font: PDFFont = await doc.embedFont(fontBytes, { subset: true });
  const m = makeMeasure(font); // cached text measuring (the big speed-up)

  // ---- letterhead background: embedded ONCE, drawn on EVERY page (Save AND Print) ----
  let bgImg: PDFImage | null = null;
  if (!bgBytes) throw new Error(`Original letterhead asset missing: ${PAGE.backgroundImagePath}`);
  try {
    bgImg = PAGE.backgroundImagePath.toLowerCase().endsWith(".png") ? await doc.embedPng(bgBytes) : await doc.embedJpg(bgBytes);
  } catch {
    throw new Error(`Original letterhead could not be embedded: ${PAGE.backgroundImagePath}`);
  }
  const newPage = (): PDFPage => {
    const pg = doc.addPage([PAGE.widthPt, PAGE.heightPt]); // exact A4, no scaling
    if (bgImg) pg.drawImage(bgImg, { x: 0, y: 0, width: PAGE.widthPt, height: PAGE.heightPt });
    beginFrame(pg); // fit the layout into this letterhead's free area (no-op for the default)
    return pg;
  };
  // ---- cover page ("About the Astrologer") — digital PDF only; Print stays a straight sheet ----
  if (mode === "digital" && ABOUT_PAGE.inPrescription && !COMPACT.on) {
    await drawCoverPage(doc, newPage(), font, m, {
      title: ABOUT_PAGE.prescriptionTitle,
      subtitle: ABOUT_PAGE.prescriptionSubtitle,
      preparedFor: data.patientName,
      date: data.date,
    });
  }
  const page = newPage();

  const L = (key: string, fallback: string) => data.labels?.[key] ?? fallback;

  // ---- flowing content area: Anushthan / Remedies / Gemstones, in the admin
  //      order (data.sections), each skipped when disabled. A single cursor
  //      advances by the ACTUAL height drawn, so sections never overlap and a
  //      full page starts a fresh sheet before drawing (never mid-block). ----
  const rb = REMEDY_BLOCK;
  type Cursor = { page: PDFPage; yMm: number; pageIndex: number };
  const cursor: Cursor = { page, yMm: CONTENT.topMm, pageIndex: 0 };

  const bottomLimitFor = (pageIndex: number) => (pageIndex === 0 ? rb.bottomLimitMm : rb.continuationBottomMm);

  /** Start a new (blank) page if `neededMm` of content won't fit before the safe bottom edge. */
  const ensureSpace = (neededMm: number) => {
    if (cursor.yMm + neededMm <= bottomLimitFor(cursor.pageIndex)) return;
    cursor.page = newPage(); // continuation page — same letterhead
    cursor.yMm = CONTENT.topMm;
    cursor.pageIndex += 1;
  };

  /** Intentional report section break. Every new page receives the exact same full-page letterhead. */
  const forceReportPage = (targetPageIndex: number) => {
    while (cursor.pageIndex < targetPageIndex) {
      cursor.page = newPage();
      cursor.yMm = CONTENT.topMm;
      cursor.pageIndex += 1;
    }
  };

  const hi = (map: Record<string, string>, v: string) => map[v] ?? v;
  const weightHi = (w: string) => w.replace(/ratti/i, "रत्ती");

  type C = { r: number; g: number; b: number };
  const fillRect = (pg: PDFPage, xMm: number, yTopMm: number, wMm: number, hMm: number, fill?: C, border?: C) => {
    const p = pt(xMm, yTopMm + hMm, mode); // bottom-left of the rect
    pg.drawRectangle({
      x: p.x, y: p.y, width: mm(wMm), height: mm(hMm),
      color: fill ? rgb(fill.r, fill.g, fill.b) : undefined,
      borderColor: border ? rgb(border.r, border.g, border.b) : undefined,
      borderWidth: border ? 0.5 : 0,
    });
  };

  // -- Remedies: one block per planet (heading + indented, wrapped body) --
  /** Maroon banner like the sample. cursor.yMm = baseline of the first text line, so the
   *  banner sits just above it and the cursor ends up where the body text starts. */
  const BANNER_TOP_OFFSET = 4.6, AFTER_BANNER = 7.8;
  /** keepWithMm = height of the content that must stay on the same page as the banner. */
  const drawSectionBanner = (title: string, keepWithMm = rb.lineHeightMm * 2) => {
    ensureSpace(AFTER_BANNER + keepWithMm);
    // never let the banner climb into the letterhead header when a section starts a fresh page
    const top = Math.max(cursor.yMm - BANNER_TOP_OFFSET, CONTENT.topMm);
    drawBanner(cursor.page, font, title, rb.startXMm, top, rb.widthMm, {
      dxMm: mode === "print" ? CALIBRATION.offsetXMm : 0, dyMm: mode === "print" ? CALIBRATION.offsetYMm : 0,
    });
    cursor.yMm += AFTER_BANNER + (top - (cursor.yMm - BANNER_TOP_OFFSET));
  };
  const drawSectionTitle = drawSectionBanner;
  const blockHeightOf = (row: PdfRemedyRow) => {
    const w = rb.widthMm - rb.indentMm;
    const n = row.remedyLines.flatMap((l) => m.wrap(`• ${l}`, w, rb.bodyFontSize)).length + (row.notes ? m.wrap(`टिप्पणी: ${row.notes}`, w, rb.bodyFontSize).length : 0);
    return rb.headingLineHeightMm + n * rb.lineHeightMm;
  };

  const drawRemedies = () => {
    if (data.remedyRows.length === 0) return;
    drawSectionBanner(L("heading_remedies", "ग्रह उपाय"), blockHeightOf(data.remedyRows[0])); // banner never sits alone at a page end
    data.remedyRows.forEach((row) => {
      const remedyLines = row.remedyLines.flatMap((l) => m.wrap(`• ${l}`, rb.widthMm - rb.indentMm, rb.bodyFontSize));
      const notesLines = row.notes ? m.wrap(`टिप्पणी: ${row.notes}`, rb.widthMm - rb.indentMm, rb.bodyFontSize) : [];
      const bodyLines = [...remedyLines, ...notesLines];
      const blockHeightMm = rb.headingLineHeightMm + bodyLines.length * rb.lineHeightMm;
      ensureSpace(blockHeightMm);
      const color = PLANET_COLORS[row.planet] ?? DEFAULT_TEXT_COLOR;
      drawText(cursor.page, font, row.planet, rb.startXMm, cursor.yMm, mode, { size: rb.headingFontSize, color });
      cursor.yMm += rb.headingLineHeightMm;
      bodyLines.forEach((line) => {
        drawText(cursor.page, font, line, rb.startXMm + rb.indentMm, cursor.yMm, mode, { size: rb.bodyFontSize });
        cursor.yMm += rb.lineHeightMm;
      });
      cursor.yMm += rb.blockGapMm;
    });
  };

  // -- Gemstones: dynamic RemedyPicker gemstone selection + standard gem rows --
  const drawGemstones = () => {
    if (data.gemRows.length === 0 && !data.selectedGemstone) return;
    drawSectionTitle(L("heading_gemstones", "रत्न"));
    if (data.selectedGemstone) {
      ensureSpace(GEMSTONE_BLOCK.rowHeightMm * 2);
      const { gemstoneName, selectedWeight, selectedPrice, quality } = data.selectedGemstone;
      const qualStr = quality ? ` (${quality})` : "";
      const selectedLine = `अनुशंसित रत्न: ${gemstoneName} · ${selectedWeight}${qualStr} · मूल्य: ₹${selectedPrice}`;
      drawTextFit(cursor.page, font, m, selectedLine, GEMSTONE_BLOCK.startXMm, cursor.yMm, rb.widthMm, mode, GEMSTONE_BLOCK.fontSize + 1, 7, SECTION_HEADING_COLOR);
      cursor.yMm += GEMSTONE_BLOCK.rowHeightMm + 2;
    }

    data.gemRows.forEach((g) => {
      ensureSpace(GEMSTONE_BLOCK.rowHeightMm);
      const color = PLANET_COLORS[g.planet] ?? DEFAULT_TEXT_COLOR;
      const rowYMm = cursor.yMm;
      const r = GEMSTONE_BLOCK.iconMm / 2;
      const cc = pt(GEMSTONE_BLOCK.startXMm + r, rowYMm - 1.2, mode);
      cursor.page.drawCircle({ x: cc.x, y: cc.y, size: mm(r), color: rgb(color.r, color.g, color.b) });
      cursor.page.drawCircle({ x: cc.x, y: cc.y, size: mm(r), borderColor: rgb(0.25, 0.25, 0.25), borderWidth: 0.4 });
      const rud = g.rudraksha ? ` · रुद्राक्ष: ${g.rudraksha}` : "";
      const price = g.price ? ` · मूल्य: ${g.price}` : "";
      const line = `रत्न: ${g.planet} — ${hi(STONE_HI, g.stone)} · ${weightHi(g.weight)} · ${hi(METAL_HI, g.metal)} · ${hi(FINGER_HI, g.finger)} · ${hi(DAY_HI, g.day)}${rud}${price}`;
      drawTextFit(cursor.page, font, m, line, GEMSTONE_BLOCK.startXMm + GEMSTONE_BLOCK.iconMm + 2, rowYMm, rb.widthMm - GEMSTONE_BLOCK.iconMm - 2, mode, GEMSTONE_BLOCK.fontSize, 7, color);
      cursor.yMm += GEMSTONE_BLOCK.rowHeightMm;
    });
  };

  // -- Anushthan: editable-title + bordered 3-column table (name/purpose/dakshina) --
  const drawAnushthan = (sec: PdfSection) => {
    // Only the first N selected anushthan are printed on the pad.
    const rows = (data.anushthanRows ?? []).slice(0, ANUSHTHAN_PRINT_LIMIT);
    if (rows.length === 0) return;
    const T = ANUSHTHAN_TABLE;
    const x0 = rb.startXMm, w = rb.widthMm;
    const w1 = w * T.col1FracW, w2 = w * T.col2FracW, w3 = w - w1 - w2;
    const cols = [
      { x: x0, w: w1, label: sec.col1 || "अनुष्ठान" },
      { x: x0 + w1, w: w2, label: sec.col2 || "उद्देश्य" },
      { x: x0 + w1 + w2, w: w3, label: sec.col3 || "दक्षिणा" },
    ];
    const totalH = AFTER_BANNER + T.headerHeightMm + rows.length * T.rowHeightMm + 2;
    ensureSpace(totalH);
    // section banner (title editable from admin)
    drawSectionBanner(sec.title || "अनुष्ठान");
    const pg = cursor.page;
    // header row
    const headerTop = cursor.yMm;
    cols.forEach((c) => {
      fillRect(pg, c.x, headerTop, c.w, T.headerHeightMm, T.headerFillColor, T.borderColor);
      drawTextFit(pg, font, m, c.label, c.x + T.cellPadMm, headerTop + T.headerHeightMm - T.cellPadMm, c.w - T.cellPadMm * 2, mode, T.headerFontSize, 6.5, T.headerTextColor);
    });
    cursor.yMm += T.headerHeightMm;
    // data rows
    rows.forEach((rrow, ri) => {
      const rowTop = cursor.yMm;
      const vals = [rrow.title, rrow.purpose, rrow.dakshina];
      cols.forEach((c, ci) => {
        fillRect(pg, c.x, rowTop, c.w, T.rowHeightMm, ri % 2 ? T.rowFillB : T.rowFillA, T.borderColor);
        drawTextFit(pg, font, m, vals[ci] ?? "", c.x + T.cellPadMm, rowTop + T.rowHeightMm - T.cellPadMm, c.w - T.cellPadMm * 2, mode, T.cellFontSize, 6.5);
      });
      cursor.yMm += T.rowHeightMm;
    });
    cursor.yMm += T.afterGapMm; // 5–8mm clear space before the next section (gemstones)
  };

  // ======================= REPORT BODY (same layout as the approved sample) =======================
  // client details → planetary positions → dasha summary → charts (D1, D9, …) → Vimshottari table,
  // then the admin-ordered sections below. Everything flows on one cursor, so nothing overlaps.
  const CW = rb.widthMm;
  const maroon = T_MAROON;
  const topBanner = (title: string, keepWithMm = 20) => {
    ensureSpace(BANNER.heightMm + keepWithMm);
    drawBanner(cursor.page, font, title, rb.startXMm, cursor.yMm, CW, {
      dxMm: mode === "print" ? CALIBRATION.offsetXMm : 0, dyMm: mode === "print" ? CALIBRATION.offsetYMm : 0,
    });
    cursor.yMm += BANNER.heightMm + 2.5;
  };
  const cell = (x: number, top: number, w: number, h: number, text: string, o: { fill?: C; color?: C; size?: number; head?: boolean } = {}) => {
    fillRect(cursor.page, x, top, w, h, o.fill, T_BORDER);
    if (text) drawTextFit(cursor.page, font, m, text, x + 1.8, top + h - 1.9, w - 3.6, mode, o.size ?? 9, 6, o.color);
  };

  if (!COMPACT.on) {
  // ---- 1. client details (2 label/value pairs per row) ----
  {
    topBanner(L("heading_client", "ग्राहक विवरण"), 24);
    const pairs: [string, string][] = [
      [L("plabel_name", "नाम"), data.patientName], [L("plabel_gender", "लिंग"), data.gender],
      [L("plabel_birth", "जन्म"), data.dob], ["जन्म समय", data.tob],
      [L("plabel_place", "स्थान"), data.place], [L("plabel_mobile", "मोबाइल"), data.mobile],
      ["लग्न", data.lagna || ""], ["चन्द्र राशि", data.moonSign || ""],
      ["नक्षत्र", data.nakshatra || ""], [L("plabel_date", "दिनांक"), data.date],
    ];
    const rowH = 5.5, lw = 25, vw = CW / 2 - lw;
    for (let i = 0; i < pairs.length; i += 2) {
      const top = cursor.yMm;
      ensureSpace(rowH);
      for (let c = 0; c < 2; c++) {
        const [k, v] = pairs[i + c];
        const x = rb.startXMm + c * (lw + vw);
        if (!k) { cell(x, cursor.yMm, lw + vw, rowH, "", { fill: T_ROW_A }); continue; }
        cell(x, cursor.yMm, lw, rowH, k, { fill: T_LABEL, color: maroon, size: 8.5 });
        cell(x + lw, cursor.yMm, vw, rowH, v, { fill: i % 4 ? T_ROW_B : T_ROW_A });
      }
      cursor.yMm = top + rowH;
    }
    cursor.yMm += 4;
  }

  // ---- 2. planetary positions table ----
  if (data.planetTable && data.planetTable.length) {
    topBanner(L("heading_planets", "ग्रह स्थिति"), 14);
    const widths = [CW * 0.2, CW * 0.2, CW * 0.18, CW * 0.28, CW * 0.14];
    const head = ["ग्रह", "राशि", "अंश", "नक्षत्र (पाद)", "भाव"];
    const rowH = 5.2;
    const drawHead = () => {
      let x = rb.startXMm;
      head.forEach((h, i) => { cell(x, cursor.yMm, widths[i], rowH + 0.6, h, { fill: T_HEAD, color: { r: 1, g: 1, b: 1 }, size: 8.2 }); x += widths[i]; });
      cursor.yMm += rowH + 0.6;
    };
    ensureSpace(rowH * 3);
    drawHead();
    data.planetTable.forEach((r, ri) => {
      if (cursor.yMm + rowH > bottomLimitFor(cursor.pageIndex)) { ensureSpace(1e4); drawHead(); }
      let x = rb.startXMm;
      [r.name, r.sign, r.degree, r.nakshatra, String(r.house)].forEach((v, i) => {
        cell(x, cursor.yMm, widths[i], rowH, v, { fill: ri % 2 ? T_ROW_B : T_ROW_A, size: 8.5, color: i === 0 ? (PLANET_COLORS[r.name] ?? undefined) : undefined });
        x += widths[i];
      });
      cursor.yMm += rowH;
    });
    cursor.yMm += 4;
  }

  // ---- 3. dasha / dosha / yog summary (editable fields) ----
  {
    const items = DASHA_ORDER.map((k) => [
      ({ mahadasha: L("label_mahadasha", "महादशा"), antardasha: L("label_antardasha", "अन्तर्दशा"), pratyantar: L("label_pratyantar", "प्र० दशा"), dosha: L("label_dosha", "दोष"), yog: L("label_yog", "योग") } as Record<string, string>)[k],
      (data[k] || "").trim(),
    ] as [string, string]).filter(([, v]) => v);
    if (items.length) {
      topBanner(L("heading_dasha", "दशा विवरण"), 14);
      const rowH = 6.2, lw = 32;
      items.forEach(([k, v], i) => {
        ensureSpace(rowH);
        cell(rb.startXMm, cursor.yMm, lw, rowH, k, { fill: T_LABEL, color: maroon, size: 9 });
        cell(rb.startXMm + lw, cursor.yMm, CW - lw, rowH, v, { fill: i % 2 ? T_ROW_B : T_ROW_A });
        cursor.yMm += rowH;
      });
      cursor.yMm += 4;
    }
  }

  // The approved report keeps client details + planetary positions together on page 2.
  // Charts and the Vimshottari table begin on page 3, never squeezed below the tables.
  if (mode === "digital" && !COMPACT.on) forceReportPage(1);

  }
  // ---- compact single-page header: Kundali (left) · client details (middle) · dasha/dosh/yog (right) ----
  function drawCompactTop() {
    const top = cursor.yMm, ac = T_MAROON;
    const title = L("heading_kundali", "लग्न कुण्डली");
    const KS = 58, KX = rb.startXMm, KY = top + 9;
    drawText(cursor.page, font, title, KX, top + 5.5, mode, { size: 15, color: ac });
    drawChart(cursor.page, KX, KY, KS, data.ascRashi ?? 0, data.planets);
    // middle: client details
    const MX = KX + KS + 5, MW = 52;
    const dobTob = [data.dob, data.tob].filter(Boolean).join(" ");
    const rows: [string, string][] = [
      [L("label_name", "नाम"), data.patientName], [L("label_mobile", "मोबाइल"), data.mobile], [L("label_gender", "लिंग"), data.gender],
      [L("label_dob", "जन्म"), dobTob], [L("label_place", "स्थान"), data.place], [L("label_date", "दिनांक"), data.date], [L("label_astrologer", "ज्योतिषी"), data.astrologer],
    ];
    const step = KS / (rows.length + 0.4);
    rows.forEach(([k, v], i) => {
      const y = KY + 4 + i * step;
      const kt = `${k}: `;
      const kw = m.mm(kt, 9.5);
      drawText(cursor.page, font, kt, MX, y, mode, { size: 9.5, color: ac });
      drawTextFit(cursor.page, font, m, v || "-", MX + kw, y, Math.max(10, MW - kw), mode, 10, 6.5);
    });
    // right: dasha / dosh / yog with an accent rule on the left
    const DX = MX + MW + 6, DW = rb.startXMm + rb.widthMm - DX;
    fillRect(cursor.page, DX - 3, KY + 1, 0.5, KS - 6, ac);
    const labels: Record<string, string> = { mahadasha: L("label_mahadasha", "महादशा"), antardasha: L("label_antardasha", "अन्तर्दशा"), pratyantar: L("label_pratyantar", "प्र० दशा"), dosha: L("label_dosha", "दोष"), yog: L("label_yog", "योग") };
    let dy = KY + 4;
    for (const k of DASHA_ORDER) {
      const v = (data[k] || "").trim();
      const lt = `${labels[k]} – `;
      const lw = m.mm(lt, 9.5);
      drawText(cursor.page, font, lt, DX, dy, mode, { size: 9.5, color: ac });
      const lines = v ? m.wrap(v, Math.max(12, DW - lw), 9.5).slice(0, 3) : [];
      lines.forEach((ln, i) => drawText(cursor.page, font, ln, DX + lw, dy + i * 4.4, mode, { size: 9.5 }));
      dy += Math.max(1, lines.length) * 4.4 + 3.6;
    }
    cursor.yMm = KY + KS + 7;
  }

  // ---- 4. charts: two per row, native vector North-Indian diamonds ----
  const drawChart = (pg: PDFPage, xMm: number, topMm: number, sizeMm: number, ascSign: number, planets: PdfPlanet[]) => {
    const G = KUNDALI_GRID, HN = KUNDALI_HOUSE_NUMBER, k = sizeMm / 64;
    const x0 = xMm, y0 = topMm, x1 = xMm + sizeMm, y1 = topMm + sizeMm, mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
    const ln = (a: number, b: number, c: number, d: number, w: number) => pg.drawLine({ start: pt(a, b, mode), end: pt(c, d, mode), thickness: w, color: rgb(G.lineColor.r, G.lineColor.g, G.lineColor.b) });
    const bx = pt(x0, y1, mode);
    pg.drawRectangle({ x: bx.x, y: bx.y, width: mm(sizeMm), height: mm(sizeMm), color: rgb(G.fillColor.r, G.fillColor.g, G.fillColor.b) });
    ln(x0, y0, x1, y1, G.innerWidth); ln(x1, y0, x0, y1, G.innerWidth);
    ln(mx, y0, x0, my, G.innerWidth); ln(x0, my, mx, y1, G.innerWidth); ln(mx, y1, x1, my, G.innerWidth); ln(x1, my, mx, y0, G.innerWidth);
    pg.drawRectangle({ x: bx.x, y: bx.y, width: mm(sizeMm), height: mm(sizeMm), borderColor: rgb(G.lineColor.r, G.lineColor.g, G.lineColor.b), borderWidth: G.outerWidth });
    const byHouse: Record<number, PdfPlanet[]> = {};
    for (const p of planets) (byHouse[p.house] ||= []).push(p);
    const ps = KUNDALI_PLANET.fontSize * Math.min(1.15, k), lineMm = KUNDALI_PLANET.lineMm * Math.min(1.15, k);
    for (let h = 1; h <= 12; h++) {
      const [fx, fy] = HOUSE_CENTERS[h];
      const cx = x0 + fx * sizeMm, cy = y0 + fy * sizeMm;
      const label = String(((ascSign + (h - 1)) % 12) + 1);
      const lw = m.mm(label, HN.fontSize);
      drawText(pg, font, label, cx - lw / 2, cy + (HN.dyMm[h] ?? -5) * k, mode, { size: HN.fontSize, color: HN.color });
      const arr = byHouse[h];
      if (!arr?.length) continue;
      const startY = cy - ((arr.length - 1) * lineMm) / 2;
      arr.forEach((p, i) => {
        const t = `${p.abbr} ${p.degree}°`;
        const w = m.mm(t, ps);
        const color = PLANET_COLORS[p.name] ?? DEFAULT_TEXT_COLOR;
        drawText(pg, font, t, cx - w / 2, startY + i * lineMm, mode, { size: ps, color });
        if (p.retro) drawText(pg, font, "वक्री", cx - w / 2 + w + 0.3, startY + i * lineMm - 1.8, mode, { size: ps * 0.5, color });
      });
    }
  };
  if (COMPACT.on) drawCompactTop();
  else {
  const charts = data.charts && data.charts.length ? data.charts : (data.planets.length ? [{ title: `${L("heading_kundali", "लग्न कुण्डली")} (D1)`, ascSign: data.ascRashi ?? 0, planets: data.planets }] : []);
  {
    // Default 78mm. With 3+ charts, shrink so that TWO rows (D1·D9 / Moon·Varshphal) fit together on one page.
    const rowOverhead = 11; // 6mm title + 5mm gap below each row
    const avail = bottomLimitFor(cursor.pageIndex) - cursor.yMm;
    const size = charts.length > 2 ? Math.max(58, Math.min(78, Math.floor((avail - 1) / 2 - rowOverhead))) : 78;
    const gap = CW - size * 2;
    for (let i = 0; i < charts.length; i += 2) {
      ensureSpace(size + 8);
      const top = cursor.yMm;
      for (let c = 0; c < 2; c++) {
        const ch = charts[i + c];
        if (!ch) continue;
        const x = rb.startXMm + c * (size + gap);
        drawTextFit(cursor.page, font, m, ch.title, x + size / 2 - m.mm(ch.title, 9.5) / 2, top + 3.6, size, mode, 9.5, 7, maroon);
        drawChart(cursor.page, x, top + 6, size, ch.ascSign, ch.planets);
      }
      cursor.yMm = top + 6 + size + 5;
    }
  }

  // ---- 5. Vimshottari dasha table ----
  if (data.dashaTable && data.dashaTable.length) {
    topBanner(L("heading_vimshottari", "विम्शोत्तरी दशा"), 14);
    const widths = [CW * 0.28, CW * 0.25, CW * 0.25, CW * 0.22];
    const rowH = 5.6;
    const drawHead = () => {
      let x = rb.startXMm;
      ["महादशा", "से", "तक", "वर्ष"].forEach((h, i) => { cell(x, cursor.yMm, widths[i], rowH + 0.6, h, { fill: T_HEAD, color: { r: 1, g: 1, b: 1 }, size: 8.5 }); x += widths[i]; });
      cursor.yMm += rowH + 0.6;
    };
    ensureSpace(rowH * 3);
    drawHead();
    data.dashaTable.forEach((r, ri) => {
      if (cursor.yMm + rowH > bottomLimitFor(cursor.pageIndex)) { ensureSpace(1e4); drawHead(); }
      let x = rb.startXMm;
      const fill = r.current ? T_CURRENT : ri % 2 ? T_ROW_B : T_ROW_A;
      [r.lord, r.from, r.to, `${r.years}${r.current ? " (चल रही)" : ""}`].forEach((v, i) => {
        cell(x, cursor.yMm, widths[i], rowH, v, { fill, size: 8.5, color: r.current ? maroon : undefined });
        x += widths[i];
      });
      cursor.yMm += rowH;
    });
    cursor.yMm += 4;
  }

  }
  // Remedies, Anushthan and gemstones occupy the dedicated fourth report page.
  if (mode === "digital" && !COMPACT.on) forceReportPage(2);

  const defaultSections: PdfSection[] = [
    { id: "anushthan", title: "अनुष्ठान", enabled: true },
    { id: "remedies", title: "उपाय", enabled: true },
    { id: "gemstones", title: "रत्न", enabled: true },
  ];
  const sections = data.sections && data.sections.length ? data.sections : defaultSections;
  for (const sec of sections) {
    if (sec.enabled === false) continue;
    if (sec.id === "remedies") drawRemedies();
    else if (sec.id === "gemstones") drawGemstones();
    else if (sec.id === "anushthan") drawAnushthan(sec);
  }

  // ---- notes (flows just below the last section, same cursor) ----
  if (data.notes) {
    const lines = m.wrap(`टिप्पणी: ${data.notes}`, NOTES_FIELD.widthMm, NOTES_FIELD.fontSize);
    ensureSpace(lines.length * NOTES_FIELD.lineHeightMm);
    // Keep the general astrologer Tipanni visually separate from the
    // planet-wise remedy notes above it, with a little breathing room.
    cursor.yMm += NOTES_FIELD.topOffsetMm;
    lines.forEach((line, i) => drawText(cursor.page, font, line, NOTES_FIELD.xMm, cursor.yMm + i * NOTES_FIELD.lineHeightMm, mode, { size: NOTES_FIELD.fontSize }));
    cursor.yMm += lines.length * NOTES_FIELD.lineHeightMm;
  }

  // ---- permanent astrologer signature (EVERY PDF) — right-aligned after the content ----
  // Auto-loaded from /public each time. `no-store` = a replaced file is picked up next time.
  try {
    const sigBytes = await loadAsset(SIGNATURE.path, { optional: true, noStore: true }); // cached for the page's life (a 404 is remembered)
    if (sigBytes) {
      const sig = await doc.embedPng(sigBytes);
      const wPt = mm(SIGNATURE.widthMm);
      const hPt = sig.height * (wPt / sig.width); // proportional height
      const hMm = hPt / MM_TO_PT;
      ensureSpace(hMm + 2);
      const bl = pt(SIGNATURE.rightMm - SIGNATURE.widthMm, cursor.yMm + 2 + hMm, mode); // top-left → bottom-left
      cursor.page.drawImage(sig, { x: bl.x, y: bl.y, width: wPt, height: hPt });
    }
  } catch {
    /* signature file not present yet — skip silently */
  }

  endFrames(doc);
  const bytes = await doc.save();
  return new Blob([bytes.buffer as ArrayBuffer], { type: "application/pdf" });
}

/** Trigger a browser download of a generated PDF blob. */
export function downloadPdf(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/** Open a generated PDF blob in a new tab. */
export function openPdfInNewTab(blob: Blob) {
  const url = URL.createObjectURL(blob);
  window.open(url, "_blank");
}
