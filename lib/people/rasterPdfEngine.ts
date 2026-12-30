import fs from "fs";
import path from "path";
import zlib from "zlib";
import crypto from "crypto";
import type {
  LetterBodyTemplate,
  LetterDocumentType,
  ResolvedPdfSignatory,
} from "@/lib/people/letterSettingsService";

const fontkit = require("fontkit");
const { PNG } = require("pngjs");

export const DPI_300_WIDTH = 2480; // 8.267 in * 300 DPI
export const DPI_300_HEIGHT = 3508; // 11.693 in * 300 DPI
export const MM_TO_PX_300 = 300 / 25.4;
export const SIG_BOX_WIDTH_PX = Math.round(55 * MM_TO_PX_300); // 650 px (55 mm)
export const SIG_BOX_HEIGHT_PX = Math.round(18 * MM_TO_PX_300); // 213 px (18 mm)
export const SIG_NAME_GAP_PX = Math.round(2 * MM_TO_PX_300); // 24 px (~2 mm)
export const SIG_RIGHT_COL_START_PX = Math.round(85 * MM_TO_PX_300); // 1004 px (~85 mm)
const A4_PT_WIDTH = 595.28;
const A4_PT_HEIGHT = 841.89;

/**
 * Computes aspect-preserving scaled size that fits inside `(boxW, boxH)`
 * and aligns to the BOTTOM-LEFT of the box so signatures share one baseline.
 */
export function fitImageInFixedBox(
  trimmedW: number,
  trimmedH: number,
  boxW = SIG_BOX_WIDTH_PX,
  boxH = SIG_BOX_HEIGHT_PX
): { drawnW: number; drawnH: number; offsetX: number; offsetY: number } {
  if (trimmedW <= 0 || trimmedH <= 0) {
    return { drawnW: 0, drawnH: 0, offsetX: 0, offsetY: boxH };
  }
  const scale = Math.min(boxW / trimmedW, boxH / trimmedH);
  const drawnW = Math.min(boxW, Math.max(1, Math.round(trimmedW * scale)));
  const drawnH = Math.min(boxH, Math.max(1, Math.round(trimmedH * scale)));
  return {
    drawnW,
    drawnH,
    offsetX: 0,
    offsetY: boxH - drawnH,
  };
}

export interface SalaryBreakupRow {
  component: string;
  monthlyRupees: number;
  annualRupees: number;
}

export interface OfficialLetterCompanyProps {
  companyNameHeader: string;
  companyNameBody: string;
  cin: string;
  registeredOfficeAddress: string;
  communicationAddress: string;
  website: string;
  email: string;
  phone: string;
}

export interface OfficialLetterPdfProps {
  documentType: LetterDocumentType;
  letterNo: string;
  issueDateFormatted: string;
  verifyUrl?: string;
  qrDataUri?: string;
  isDraft: boolean;
  company: OfficialLetterCompanyProps;
  logoDataUri?: string;
  logoSvgXml?: string;
  signatories: ResolvedPdfSignatory[];
  template: LetterBodyTemplate;

  salutation: string;
  fullNameOnly: string;
  pronoun?: "he" | "she" | "they" | string | null;
  city?: string | null;

  registerNumber?: string | null;
  institution?: string | null;
  degree?: string | null;
  department?: string | null;
  yearOfStudy?: string | null;
  role?: string | null;
  durationWeeks?: number | null;
  startDateFormatted?: string | null;
  endDateFormatted?: string | null;
  modeLabel?: string | null;
  isPaid?: boolean;
  stipendAmount?: number | null;
  showModeRow?: boolean;
  showStipendRow?: boolean;
  ndaRequired?: boolean;
  bonafidePurpose?: string | null;
  projectsText?: string | null;
  projectSummary?: string | null;
  performanceText?: string | null;
  showPerformanceRow?: boolean;
  conductText?: string | null;

  designation?: string | null;
  workLocation?: string | null;
  dateOfJoiningFormatted?: string | null;
  employmentType?: string | null;
  annualCtcDigits?: number | null;
  annualCtcWords?: string | null;
  probationPeriod?: string | null;
  noticePeriod?: string | null;
  reportingTo?: string | null;
  workingDaysHours?: string | null;
  acceptByFormatted?: string | null;
  salaryBreakupRows?: SalaryBreakupRow[];

  employeeId?: string | null;
  joiningDateFormatted?: string | null;
  relievingDateFormatted?: string | null;
  isCurrentEmployee?: boolean;
}

type RgbColor = readonly [number, number, number];

const COL_NAVY: RgbColor = [31, 42, 68]; // #1F2A44
const COL_ORANGE: RgbColor = [232, 119, 34]; // #E87722
const COL_BODY: RgbColor = [45, 51, 62];
const COL_DARK: RgbColor = [17, 24, 39];
const COL_GREY: RgbColor = [82, 91, 107];
const COL_TBL_BORDER: RgbColor = [217, 217, 217]; // #D9D9D9
const COL_TBL_LABEL_BG: RgbColor = [245, 246, 248]; // #F5F6F8
const COL_RULE_LIGHT: RgbColor = [203, 213, 225];
const COL_DRAFT_BG: RgbColor = [248, 250, 252];

export function indefiniteArticle(phrase?: string | null): "a" | "an" {
  const s = String(phrase || "")
    .trim()
    .replace(/^[^a-zA-Z0-9]+/, "");
  if (!s) return "a";
  const firstWord = s.split(/\s+/)[0];
  const lower = firstWord.toLowerCase();

  // Acronyms read letter-by-letter whose first letter has vowel sound: AI, HR, FPGA, IOT/IoT, ML, LED, PCB ("pee" -> a), SQL ("es" -> an), LLM ("el" -> an), R&D ("ar" -> an), UI/UAV ("yoo" -> a)
  if (/^(ui|ux|uav|usb|uni)/i.test(lower)) return "a";
  if (/^(ai|ml|hr|it|iot|fpga|llm|r&d|sql|seo|sdr|rfid|ec|ece|eee|avr)\b/i.test(lower)) {
    return "an";
  }
  if (/^(hour|honest|honor|honour)/i.test(lower)) return "an";
  if (/^[aeiou]/i.test(lower)) return "an";
  return "a";
}

export function getPronounForms(pronoun?: string | null) {
  const p = String(pronoun || "they").toLowerCase();
  if (p === "he") return { subj: "he", obj: "him", poss: "his" };
  if (p === "she") return { subj: "she", obj: "her", poss: "her" };
  return { subj: "they", obj: "them", poss: "their" };
}

export function cleanTemplateEscapes(text: string): string {
  return String(text || "")
    .replace(/\\u2013/g, "–")
    .replace(/\\u2014/g, "—")
    .replace(/\\u2019/g, "’")
    .replace(/\\u2018/g, "‘")
    .replace(/\\u00b7/g, "·")
    .replace(/\\u20b9/g, "Rs.");
}

export function interpolateLetterTemplate(
  template: string,
  vars: Record<string, string>
): string {
  const cleaned = cleanTemplateEscapes(template);
  return cleaned.replace(/\{([a-zA-Z0-9_]+)\}/g, (_, key) =>
    vars[key] !== undefined ? vars[key] : `{${key}}`
  );
}

// ─── Font Loading & 4x4 Supersampled Glyph Cache ──────────────────────────

let regularFont: any = null;
let boldFont: any = null;

function resolveBundledFontPath(fileName: string): string {
  const candidates = [
    path.join(process.cwd(), "lib", "people", "assets", "fonts", fileName),
    path.join(__dirname, "assets", "fonts", fileName),
    path.join(process.cwd(), "public", "fonts", fileName),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return candidates[0];
}

function getFonts() {
  if (!regularFont || !boldFont) {
    const regPath = resolveBundledFontPath("Roboto-Regular.ttf");
    const boldPath = resolveBundledFontPath("Roboto-Bold.ttf");
    regularFont = fontkit.openSync(regPath);
    boldFont = fontkit.openSync(boldPath);
  }
  return { regularFont, boldFont };
}

interface RasterGlyph {
  w: number;
  h: number;
  ox: number; // pixel offset from penX to left edge of bitmap
  oy: number; // pixel offset from baselineY to top edge of bitmap
  alpha: Uint8Array;
}

const glyphCache = new Map<string, RasterGlyph>();

interface EdgeSeg {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

function flattenQuad(
  x0: number,
  y0: number,
  cx: number,
  cy: number,
  x1: number,
  y1: number,
  out: EdgeSeg[],
  depth = 0
) {
  if (depth >= 4) {
    out.push({ x0, y0, x1, y1 });
    return;
  }
  const dx = x1 - x0;
  const dy = y1 - y0;
  const d = Math.abs((cx - x1) * dy - (cy - y1) * dx);
  if (d <= 0.35 * Math.hypot(dx, dy) + 0.15) {
    out.push({ x0, y0, x1, y1 });
    return;
  }
  const x01 = (x0 + cx) * 0.5;
  const y01 = (y0 + cy) * 0.5;
  const x12 = (cx + x1) * 0.5;
  const y12 = (cy + y1) * 0.5;
  const xm = (x01 + x12) * 0.5;
  const ym = (y01 + y12) * 0.5;
  flattenQuad(x0, y0, x01, y01, xm, ym, out, depth + 1);
  flattenQuad(xm, ym, x12, y12, x1, y1, out, depth + 1);
}

function flattenCubic(
  x0: number,
  y0: number,
  c1x: number,
  c1y: number,
  c2x: number,
  c2y: number,
  x1: number,
  y1: number,
  out: EdgeSeg[],
  depth = 0
) {
  if (depth >= 4) {
    out.push({ x0, y0, x1, y1 });
    return;
  }
  const mx = (x0 + 3 * c1x + 3 * c2x + x1) / 8;
  const my = (y0 + 3 * c1y + 3 * c2y + y1) / 8;
  const lx = (x0 + x1) * 0.5;
  const ly = (y0 + y1) * 0.5;
  if (Math.hypot(mx - lx, my - ly) <= 0.25) {
    out.push({ x0, y0, x1, y1 });
    return;
  }
  const p01x = (x0 + c1x) * 0.5;
  const p01y = (y0 + c1y) * 0.5;
  const p12x = (c1x + c2x) * 0.5;
  const p12y = (c1y + c2y) * 0.5;
  const p23x = (c2x + x1) * 0.5;
  const p23y = (c2y + y1) * 0.5;
  const p012x = (p01x + p12x) * 0.5;
  const p012y = (p01y + p12y) * 0.5;
  const p123x = (p12x + p23x) * 0.5;
  const p123y = (p12y + p23y) * 0.5;
  const pmx = (p012x + p123x) * 0.5;
  const pmy = (p012y + p123y) * 0.5;
  flattenCubic(x0, y0, p01x, p01y, p012x, p012y, pmx, pmy, out, depth + 1);
  flattenCubic(pmx, pmy, p123x, p123y, p23x, p23y, x1, y1, out, depth + 1);
}

function rasterizeGlyph(glyph: any, font: any, fontPx: number, isBold: boolean): RasterGlyph {
  const key = `${isBold ? "B" : "R"}:${Math.round(fontPx * 2)}:${glyph.id}`;
  const cached = glyphCache.get(key);
  if (cached) return cached;

  const scale = fontPx / font.unitsPerEm;
  const cmds = glyph.path?.commands || [];
  if (cmds.length === 0) {
    const empty = { w: 0, h: 0, ox: 0, oy: 0, alpha: new Uint8Array(0) };
    glyphCache.set(key, empty);
    return empty;
  }

  const bbox = glyph.bbox;
  const ox = Math.floor(bbox.minX * scale) - 1;
  const oy = Math.floor(-bbox.maxY * scale) - 1;
  const w = Math.max(1, Math.ceil(bbox.maxX * scale) + 1 - ox);
  const h = Math.max(1, Math.ceil(-bbox.minY * scale) + 1 - oy);

  const SS = 4; // 4x4 supersampling for crisp anti-aliasing at 300 DPI
  const ssScale = scale * SS;
  const offX = -ox * SS;
  const offY = -oy * SS;

  const segs: EdgeSeg[] = [];
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;

  for (const cmd of cmds) {
    const a = cmd.args;
    if (cmd.command === "moveTo") {
      cx = a[0] * ssScale + offX;
      cy = -a[1] * ssScale + offY;
      sx = cx;
      sy = cy;
    } else if (cmd.command === "lineTo") {
      const nx = a[0] * ssScale + offX;
      const ny = -a[1] * ssScale + offY;
      segs.push({ x0: cx, y0: cy, x1: nx, y1: ny });
      cx = nx;
      cy = ny;
    } else if (cmd.command === "quadraticCurveTo") {
      const cpx = a[0] * ssScale + offX;
      const cpy = -a[1] * ssScale + offY;
      const nx = a[2] * ssScale + offX;
      const ny = -a[3] * ssScale + offY;
      flattenQuad(cx, cy, cpx, cpy, nx, ny, segs);
      cx = nx;
      cy = ny;
    } else if (cmd.command === "bezierCurveTo") {
      const cp1x = a[0] * ssScale + offX;
      const cp1y = -a[1] * ssScale + offY;
      const cp2x = a[2] * ssScale + offX;
      const cp2y = -a[3] * ssScale + offY;
      const nx = a[4] * ssScale + offX;
      const ny = -a[5] * ssScale + offY;
      flattenCubic(cx, cy, cp1x, cp1y, cp2x, cp2y, nx, ny, segs);
      cx = nx;
      cy = ny;
    } else if (cmd.command === "closePath") {
      if (cx !== sx || cy !== sy) {
        segs.push({ x0: cx, y0: cy, x1: sx, y1: sy });
      }
      cx = sx;
      cy = sy;
    }
  }

  const ssH = h * SS;
  const counts = new Uint8Array(w * h);
  const xs: number[] = [];

  for (let syRow = 0; syRow < ssH; syRow++) {
    const scanY = syRow + 0.5;
    xs.length = 0;
    for (let i = 0; i < segs.length; i++) {
      const sg = segs[i];
      if ((sg.y0 <= scanY && sg.y1 > scanY) || (sg.y1 <= scanY && sg.y0 > scanY)) {
        const t = (scanY - sg.y0) / (sg.y1 - sg.y0);
        xs.push(sg.x0 + t * (sg.x1 - sg.x0));
      }
    }
    if (xs.length < 2) continue;
    xs.sort((a, b) => a - b);

    const py = Math.floor(syRow / SS);
    const rowBase = py * w;
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const startX = Math.max(0, Math.floor(xs[k]));
      const endX = Math.min(w * SS, Math.ceil(xs[k + 1]));
      for (let sxx = startX; sxx < endX; sxx++) {
        counts[rowBase + (sxx >> 2)]++;
      }
    }
  }

  const alpha = new Uint8Array(w * h);
  for (let i = 0; i < alpha.length; i++) {
    const c = counts[i];
    alpha[i] = c >= 16 ? 255 : (c * 255 + 8) >> 4;
  }

  const rg: RasterGlyph = { w, h, ox, oy, alpha };
  glyphCache.set(key, rg);
  return rg;
}

// ─── 300 DPI Canvas Operations ──────────────────────────────────────────

class RasterCanvas {
  readonly width = DPI_300_WIDTH;
  readonly height = DPI_300_HEIGHT;
  readonly data = new Uint8Array(DPI_300_WIDTH * DPI_300_HEIGHT * 3).fill(255);

  blendPixel(x: number, y: number, color: RgbColor, alpha01: number) {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height || alpha01 <= 0) return;
    const idx = (y * this.width + x) * 3;
    const inv = 1 - alpha01;
    this.data[idx] = Math.round(this.data[idx] * inv + color[0] * alpha01);
    this.data[idx + 1] = Math.round(this.data[idx + 1] * inv + color[1] * alpha01);
    this.data[idx + 2] = Math.round(this.data[idx + 2] * inv + color[2] * alpha01);
  }

  fillRect(x: number, y: number, w: number, h: number, color: RgbColor) {
    const x0 = Math.max(0, Math.round(x));
    const y0 = Math.max(0, Math.round(y));
    const x1 = Math.min(this.width, Math.round(x + w));
    const y1 = Math.min(this.height, Math.round(y + h));
    for (let py = y0; py < y1; py++) {
      let idx = (py * this.width + x0) * 3;
      for (let px = x0; px < x1; px++) {
        this.data[idx++] = color[0];
        this.data[idx++] = color[1];
        this.data[idx++] = color[2];
      }
    }
  }

  strokeRect(x: number, y: number, w: number, h: number, thickness: number, color: RgbColor) {
    this.fillRect(x, y, w, thickness, color);
    this.fillRect(x, y + h - thickness, w, thickness, color);
    this.fillRect(x, y, thickness, h, color);
    this.fillRect(x + w - thickness, y, thickness, h, color);
  }

  drawGuillocheBackground() {
    const yMin = 395;
    const yMax = 3190;
    const colNavyTint: RgbColor = [228, 235, 245];
    const colOrangeTint: RgbColor = [249, 236, 223];

    for (let curve = 0; curve < 14; curve++) {
      const baseY = yMin + ((yMax - yMin) * (curve + 0.5)) / 14;
      const color = curve % 3 === 0 ? colOrangeTint : colNavyTint;
      const freq1 = 0.0042 + (curve % 4) * 0.0007;
      const freq2 = 0.0115;
      const phase = curve * 0.7;

      for (let x = 90; x < this.width - 90; x++) {
        const dy =
          Math.sin(x * freq1 + phase) * 52 +
          Math.cos(x * freq2 - phase * 0.5) * 22 +
          Math.sin(x * 0.0021) * 18;
        const py = Math.round(baseY + dy);
        this.blendPixel(x, py, color, 0.55);
        this.blendPixel(x, py + 1, color, 0.35);
      }
    }

    // Subtle rosette border accent lines top & bottom of body
    for (let x = 155; x < this.width - 155; x++) {
      const w1 = Math.sin(x * 0.032) * 5 + Math.cos(x * 0.017) * 4;
      this.blendPixel(x, Math.round(3175 + w1), colNavyTint, 0.65);
    }
  }

  drawPngImage(
    dataUriOrBuf: string | Buffer,
    dx: number,
    dy: number,
    targetW: number,
    targetH?: number,
    opacity = 1,
    nearestNeighbor = false,
    trimAlpha = false,
    fitMode: "stretch" | "bottomLeft" = "stretch"
  ): { drawnW: number; drawnH: number } {
    let rawBuf: Buffer;
    if (typeof dataUriOrBuf === "string") {
      const comma = dataUriOrBuf.indexOf(",");
      if (comma === -1) return { drawnW: 0, drawnH: 0 };
      rawBuf = Buffer.from(dataUriOrBuf.slice(comma + 1), "base64");
    } else {
      rawBuf = dataUriOrBuf;
    }

    const png = PNG.sync.read(rawBuf);
    const fullW = png.width;
    const fullH = png.height;

    let srcX0 = 0;
    let srcY0 = 0;
    let sw = fullW;
    let sh = fullH;
    if (trimAlpha) {
      let minX = fullW;
      let minY = fullH;
      let maxX = -1;
      let maxY = -1;
      for (let y = 0; y < fullH; y++) {
        for (let x = 0; x < fullW; x++) {
          if (png.data[(y * fullW + x) * 4 + 3] > 8) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }
      if (maxX >= minX && maxY >= minY) {
        srcX0 = minX;
        srcY0 = minY;
        sw = maxX - minX + 1;
        sh = maxY - minY + 1;
      }
    }

    let dw: number;
    let dh: number;
    let ix0: number;
    let iy0: number;

    if (fitMode === "bottomLeft" && targetH) {
      const fit = fitImageInFixedBox(sw, sh, targetW, targetH);
      dw = fit.drawnW;
      dh = fit.drawnH;
      ix0 = Math.round(dx + fit.offsetX);
      iy0 = Math.round(dy + fit.offsetY);
    } else {
      dw = Math.max(1, Math.round(targetW));
      dh = targetH ? Math.max(1, Math.round(targetH)) : Math.max(1, Math.round((dw * sh) / sw));
      ix0 = Math.round(dx);
      iy0 = Math.round(dy);
    }

    for (let py = 0; py < dh; py++) {
      const dstY = iy0 + py;
      if (dstY < 0 || dstY >= this.height) continue;

      const syFloat = ((py + 0.5) * sh) / dh - 0.5;
      const sy0 = srcY0 + Math.max(0, Math.min(sh - 1, Math.floor(syFloat)));
      const sy1 = srcY0 + Math.max(0, Math.min(sh - 1, Math.floor(syFloat) + 1));
      const fy = nearestNeighbor ? 0 : Math.max(0, syFloat - Math.floor(syFloat));

      for (let px = 0; px < dw; px++) {
        const dstX = ix0 + px;
        if (dstX < 0 || dstX >= this.width) continue;

        const sxFloat = ((px + 0.5) * sw) / dw - 0.5;
        const sx0 = srcX0 + Math.max(0, Math.min(sw - 1, Math.floor(sxFloat)));
        const sx1 = srcX0 + Math.max(0, Math.min(sw - 1, Math.floor(sxFloat) + 1));
        const fx = nearestNeighbor ? 0 : Math.max(0, sxFloat - Math.floor(sxFloat));

        const i00 = (sy0 * fullW + sx0) * 4;
        const i10 = (sy0 * fullW + sx1) * 4;
        const i01 = (sy1 * fullW + sx0) * 4;
        const i11 = (sy1 * fullW + sx1) * 4;

        const w00 = (1 - fx) * (1 - fy);
        const w10 = fx * (1 - fy);
        const w01 = (1 - fx) * fy;
        const w11 = fx * fy;

        const a =
          (png.data[i00 + 3] * w00 +
            png.data[i10 + 3] * w10 +
            png.data[i01 + 3] * w01 +
            png.data[i11 + 3] * w11) /
          255;
        const effA = a * opacity;
        if (effA <= 0.004) continue;

        const r =
          png.data[i00] * w00 +
          png.data[i10] * w10 +
          png.data[i01] * w01 +
          png.data[i11] * w11;
        const g =
          png.data[i00 + 1] * w00 +
          png.data[i10 + 1] * w10 +
          png.data[i01 + 1] * w01 +
          png.data[i11 + 1] * w11;
        const b =
          png.data[i00 + 2] * w00 +
          png.data[i10 + 2] * w10 +
          png.data[i01 + 2] * w01 +
          png.data[i11 + 2] * w11;

        const dstIdx = (dstY * this.width + dstX) * 3;
        const inv = 1 - effA;
        this.data[dstIdx] = Math.round(this.data[dstIdx] * inv + r * effA);
        this.data[dstIdx + 1] = Math.round(this.data[dstIdx + 1] * inv + g * effA);
        this.data[dstIdx + 2] = Math.round(this.data[dstIdx + 2] * inv + b * effA);
      }
    }

    return { drawnW: dw, drawnH: dh };
  }

  measureText(text: string, fontPx: number, isBold: boolean): number {
    const { regularFont: reg, boldFont: bld } = getFonts();
    const font = isBold ? bld : reg;
    const run = font.layout(text);
    const scale = fontPx / font.unitsPerEm;
    let total = 0;
    for (const pos of run.positions) {
      total += pos.xAdvance * scale;
    }
    return total;
  }

  drawText(
    text: string,
    x: number,
    baselineY: number,
    fontPx: number,
    color: RgbColor,
    isBold = false,
    opacity = 1
  ): number {
    const { regularFont: reg, boldFont: bld } = getFonts();
    const font = isBold ? bld : reg;
    const run = font.layout(text);
    const scale = fontPx / font.unitsPerEm;
    let penX = x;

    for (let i = 0; i < run.glyphs.length; i++) {
      const g = run.glyphs[i];
      const pos = run.positions[i];
      const rg = rasterizeGlyph(g, font, fontPx, isBold);
      if (rg.w > 0 && rg.h > 0) {
        const gx0 = Math.round(penX + pos.xOffset * scale + rg.ox);
        const gy0 = Math.round(baselineY - pos.yOffset * scale + rg.oy);
        for (let py = 0; py < rg.h; py++) {
          const dstY = gy0 + py;
          if (dstY < 0 || dstY >= this.height) continue;
          const rowSrc = py * rg.w;
          for (let px = 0; px < rg.w; px++) {
            const cov = rg.alpha[rowSrc + px];
            if (cov === 0) continue;
            const dstX = gx0 + px;
            if (dstX < 0 || dstX >= this.width) continue;
            const a = (cov / 255) * opacity;
            const idx = (dstY * this.width + dstX) * 3;
            const inv = 1 - a;
            this.data[idx] = Math.round(this.data[idx] * inv + color[0] * a);
            this.data[idx + 1] = Math.round(this.data[idx + 1] * inv + color[1] * a);
            this.data[idx + 2] = Math.round(this.data[idx + 2] * inv + color[2] * a);
          }
        }
      }
      penX += pos.xAdvance * scale;
    }

    return penX - x;
  }

  drawDiagonalText(
    text: string,
    centerX: number,
    centerY: number,
    fontPx: number,
    color: RgbColor,
    angleRad: number,
    isBold = false,
    opacity = 0.08
  ) {
    const { regularFont: reg, boldFont: bld } = getFonts();
    const font = isBold ? bld : reg;
    const run = font.layout(text);
    const scale = fontPx / font.unitsPerEm;
    let totalW = 0;
    for (const p of run.positions) totalW += p.xAdvance * scale;

    const cosA = Math.cos(angleRad);
    const sinA = Math.sin(angleRad);
    let penX = -totalW / 2;

    for (let i = 0; i < run.glyphs.length; i++) {
      const g = run.glyphs[i];
      const pos = run.positions[i];
      const rg = rasterizeGlyph(g, font, fontPx, isBold);
      const localX = penX + pos.xOffset * scale + rg.ox;
      const localY = -pos.yOffset * scale + rg.oy;
      for (let py = 0; py < rg.h; py++) {
        for (let px = 0; px < rg.w; px++) {
          const cov = rg.alpha[py * rg.w + px];
          if (cov === 0) continue;
          const lx = localX + px;
          const ly = localY + py;
          const dx = Math.round(centerX + lx * cosA - ly * sinA);
          const dy = Math.round(centerY + lx * sinA + ly * cosA);
          this.blendPixel(dx, dy, color, (cov / 255) * opacity);
        }
      }
      penX += pos.xAdvance * scale;
    }
  }
}

// ─── Rich Text Paragraph & Justification Layout ─────────────────────────

interface TextSpan {
  text: string;
  bold: boolean;
}

interface RichSegment {
  text: string;
  bold: boolean;
  width: number;
}

interface WordUnit {
  segments: RichSegment[];
  width: number;
}

function parseInlineSpans(raw: string): TextSpan[] {
  const cleaned = cleanTemplateEscapes(raw);
  const parts = cleaned.split(/(\*\*[^*]+\*\*)/g);
  return parts
    .filter((p) => p.length > 0)
    .map((p) =>
      p.startsWith("**") && p.endsWith("**") && p.length > 4
        ? { text: p.slice(2, -2), bold: true }
        : { text: p, bold: false }
    );
}

export function tokenizeRichTextUnits(rawText: string): Array<Array<{ text: string; bold: boolean }>> {
  const spans = parseInlineSpans(rawText);
  const units: Array<Array<{ text: string; bold: boolean }>> = [];
  let current: Array<{ text: string; bold: boolean }> = [];

  for (const sp of spans) {
    const parts = sp.text.split(/(\s+)/);
    for (const part of parts) {
      if (!part) continue;
      if (/^\s+$/.test(part)) {
        if (current.length > 0) {
          units.push(current);
          current = [];
        }
      } else {
        current.push({ text: part, bold: sp.bold });
      }
    }
  }
  if (current.length > 0) units.push(current);
  return units;
}

export function renderRichTextJoinedString(rawText: string): string {
  return tokenizeRichTextUnits(rawText)
    .map((u) => u.map((s) => s.text).join(""))
    .join(" ");
}

function layoutRichLines(
  canvas: RasterCanvas,
  rawText: string,
  maxWidth: number,
  fontPx: number
): WordUnit[][] {
  const rawUnits = tokenizeRichTextUnits(rawText);
  const units: WordUnit[] = rawUnits.map((segList) => {
    const segments: RichSegment[] = segList.map((s) => ({
      text: s.text,
      bold: s.bold,
      width: canvas.measureText(s.text, fontPx, s.bold),
    }));
    const width = segments.reduce((sum, s) => sum + s.width, 0);
    return { segments, width };
  });

  const spaceW = canvas.measureText(" ", fontPx, false);
  const lines: WordUnit[][] = [];
  let cur: WordUnit[] = [];
  let curW = 0;

  for (const unit of units) {
    const needed = cur.length === 0 ? unit.width : curW + spaceW + unit.width;
    if (cur.length > 0 && needed > maxWidth) {
      lines.push(cur);
      cur = [unit];
      curW = unit.width;
    } else {
      cur.push(unit);
      curW = needed;
    }
  }
  if (cur.length > 0) lines.push(cur);
  return lines;
}

function drawParagraph(
  canvas: RasterCanvas,
  rawText: string,
  x: number,
  startY: number,
  maxWidth: number,
  fontPx: number,
  lineHeight: number,
  color: RgbColor,
  justify = true
): number {
  const lines = layoutRichLines(canvas, rawText, maxWidth, fontPx);
  const spaceW = canvas.measureText(" ", fontPx, false);
  let y = startY;

  for (let li = 0; li < lines.length; li++) {
    const line = lines[li];
    const isLast = li === lines.length - 1;
    const wordsW = line.reduce((s, u) => s + u.width, 0);
    const gaps = line.length - 1;
    const gapW =
      justify && !isLast && gaps > 0
        ? Math.min(spaceW * 3.2, (maxWidth - wordsW) / gaps)
        : spaceW;

    let penX = x;
    for (let wi = 0; wi < line.length; wi++) {
      const unit = line[wi];
      for (const seg of unit.segments) {
        canvas.drawText(seg.text, penX, y, fontPx, color, seg.bold);
        penX += seg.width;
      }
      if (wi < gaps) penX += gapW;
    }
    y += lineHeight;
  }

  return y;
}

function drawPlainWrapped(
  canvas: RasterCanvas,
  text: string,
  x: number,
  startY: number,
  maxWidth: number,
  fontPx: number,
  lineHeight: number,
  color: RgbColor,
  isBold = false,
  align: "left" | "center" | "right" = "left"
): number {
  const words = cleanTemplateEscapes(text).split(/\s+/).filter(Boolean);
  const spaceW = canvas.measureText(" ", fontPx, isBold);
  const lines: Array<{ text: string; width: number }> = [];
  let cur = "";
  let curW = 0;

  for (const w of words) {
    const ww = canvas.measureText(w, fontPx, isBold);
    const nextW = cur ? curW + spaceW + ww : ww;
    if (cur && nextW > maxWidth) {
      lines.push({ text: cur, width: curW });
      cur = w;
      curW = ww;
    } else {
      cur = cur ? `${cur} ${w}` : w;
      curW = nextW;
    }
  }
  if (cur) lines.push({ text: cur, width: curW });

  let y = startY;
  for (const l of lines) {
    const drawX =
      align === "center"
        ? x + (maxWidth - l.width) / 2
        : align === "right"
        ? x + maxWidth - l.width
        : x;
    canvas.drawText(l.text, drawX, y, fontPx, color, isBold);
    y += lineHeight;
  }
  return y;
}

interface LetterHeaderFooterProps {
  company: OfficialLetterCompanyProps;
  logoDataUri?: string;
  isDraft: boolean;
  verifyUrl?: string;
  includeVerifyLine?: boolean;
  customVerifyLine?: string;
}

export interface CustomLetterheadPdfProps {
  company: OfficialLetterCompanyProps;
  logoDataUri?: string;
  logoSvgXml?: string;
  signatories: ResolvedPdfSignatory[];
  issueDateFormatted: string;
  refNo?: string;
  recipientBlock?: string;
  title?: string;
  subject?: string;
  salutation?: string;
  bodyContent: string;
  closingLine?: string;
  isDraft: boolean;
  includeQr?: boolean;
  verifyUrl?: string;
  verifyBaseUrl?: string;
  qrDataUri?: string;
}

function drawHeaderAndBackground(
  canvas: RasterCanvas,
  props: LetterHeaderFooterProps,
  displayRef: string,
  fullName: string
) {
  const { company, logoDataUri, isDraft } = props;

  // 1. Procedural Guilloche anti-forgery security weave
  canvas.drawGuillocheBackground();

  // 2. Repeating diagonal microtext across page
  const microRepeat = `${displayRef} · ${fullName} · ${company.companyNameBody}`;
  for (let rowY = 560; rowY <= 3020; rowY += 460) {
    for (let colX = 480; colX <= 2050; colX += 920) {
      canvas.drawDiagonalText(
        microRepeat,
        colX,
        rowY,
        24,
        [148, 163, 184],
        -0.46,
        false,
        0.09
      );
    }
  }

  // 3. Centered ~6% Logo Watermark
  if (logoDataUri) {
    canvas.drawPngImage(logoDataUri, (canvas.width - 960) / 2, 1180, 960, undefined, 0.06);
  }

  // 4. Giant Draft watermark when unapproved
  if (isDraft) {
    canvas.drawDiagonalText(
      "DRAFT – NOT VALID",
      canvas.width / 2,
      canvas.height / 2,
      148,
      [220, 38, 38],
      -0.48,
      true,
      0.16
    );
  }

  // 5. Header matching official TAMIZH TECH PRIVATE LIMITED.pdf template:
  // Circular logo left + bold dark header + muted charcoal CIN/Working Address/Contact + double rule (Orange + Navy)
  const marginL = 155;
  const contentW = canvas.width - 2 * marginL; // 2170
  const logoPx = 300; // ~25.4 mm at 300 DPI matching official template proportion
  const headerMetaColor: RgbColor = [55, 65, 81];
  let headerBottomY = 365;

  if (logoDataUri) {
    const res = canvas.drawPngImage(logoDataUri, marginL, 88, logoPx, undefined, 1);
    headerBottomY = Math.max(headerBottomY, 88 + res.drawnH);
  }

  const rightX = marginL + logoPx + 46;
  const rightMaxW = contentW - (rightX - marginL);
  let titlePx = 112;
  while (titlePx > 56 && canvas.measureText(company.companyNameHeader, titlePx, true) > rightMaxW) {
    titlePx -= 2;
  }
  canvas.drawText(company.companyNameHeader, rightX, 168, titlePx, COL_DARK, true);
  canvas.drawText(`CIN: ${company.cin}`, rightX, 232, 42, headerMetaColor, false);
  const addrEndY = drawPlainWrapped(
    canvas,
    company.communicationAddress,
    rightX,
    286,
    rightMaxW,
    40,
    48,
    headerMetaColor,
    false
  );
  const contactText = [company.website, company.email, company.phone].filter(Boolean).join(" | ");
  const contactY = Math.max(340, addrEndY + 6);
  const contactEndY = drawPlainWrapped(
    canvas,
    contactText,
    rightX,
    contactY,
    rightMaxW,
    40,
    46,
    headerMetaColor,
    false
  );

  const orangeRuleY = Math.max(headerBottomY, contactEndY - 8) + 22;
  canvas.fillRect(marginL, orangeRuleY, contentW, 12, COL_ORANGE);
  const navyRuleY = orangeRuleY + 18; // 6 px clean gap between orange and navy bars
  canvas.fillRect(marginL, navyRuleY, contentW, 5, COL_NAVY);
  return navyRuleY + 5;
}

function drawFooter(
  canvas: RasterCanvas,
  props: LetterHeaderFooterProps,
  displayRef: string,
  fullName: string
) {
  const { company, verifyUrl, isDraft, includeVerifyLine = true, customVerifyLine } = props;
  const marginL = 155;
  const contentW = canvas.width - 2 * marginL;
  const footerRuleY = 3215;

  canvas.fillRect(marginL, footerRuleY, contentW, 3, COL_RULE_LIGHT);

  const statutoryLine = cleanTemplateEscapes(
    `${company.companyNameHeader} | CIN: ${company.cin} | Regd. Office: ${company.registeredOfficeAddress}`
  );
  let y = drawPlainWrapped(
    canvas,
    statutoryLine,
    marginL,
    footerRuleY + 42,
    contentW,
    31,
    38,
    [55, 65, 81],
    false,
    "center"
  );

  if (customVerifyLine && !isDraft) {
    y = drawPlainWrapped(
      canvas,
      customVerifyLine,
      marginL,
      y + 4,
      contentW,
      29,
      36,
      COL_NAVY,
      true,
      "center"
    );
  } else if (includeVerifyLine) {
    const validLine = isDraft
      ? "DRAFT PREVIEW – Official verification URL issued only upon Super Admin approval."
      : `This document is valid only when verified at ${verifyUrl || "https://tamizhtech-erp.vercel.app"}. Any alteration renders it invalid.`;

    y = drawPlainWrapped(
      canvas,
      validLine,
      marginL,
      y + 4,
      contentW,
      29,
      36,
      COL_NAVY,
      true,
      "center"
    );
  }

  const micro = isDraft
    ? `DRAFT · ${fullName} · ${company.companyNameBody}`
    : `${displayRef} · ${fullName} · ${company.companyNameBody} · ${displayRef} · ${fullName} · ${company.companyNameBody}`;
  drawPlainWrapped(
    canvas,
    micro,
    marginL,
    y + 4,
    contentW,
    23,
    28,
    [156, 163, 175],
    false,
    "center"
  );
}

function drawSignatoriesAndQr(
  canvas: RasterCanvas,
  params: {
    marginL: number;
    contentW: number;
    yAfterBody: number;
    footerRuleY: number;
    signatories: ResolvedPdfSignatory[];
    isDraft: boolean;
    closingSalutation?: string;
    qrDataUri?: string;
    verifyUrl?: string;
    displayRef: string;
  }
) {
  const {
    marginL,
    contentW,
    yAfterBody,
    footerRuleY,
    signatories,
    isDraft,
    closingSalutation = "Yours sincerely,",
    qrDataUri,
    verifyUrl,
    displayRef,
  } = params;

  const sigBoxW = SIG_BOX_WIDTH_PX; // 650 px (55 mm)
  const sigBoxH = SIG_BOX_HEIGHT_PX; // 213 px (18 mm)
  const sigToNameGapPx = SIG_NAME_GAP_PX; // 24 px (~2 mm below box bottom)
  const nameAscenderPx = 29;
  const isBoth = signatories.length > 1;
  const sigColXs = isBoth ? [marginL, SIG_RIGHT_COL_START_PX] : [marginL];

  // Fixed Y for box & name baseline shared across every signatory block
  const sigStartY = Math.min(yAfterBody + 125, footerRuleY - 430);
  const sigBoxTopY = sigStartY + 24;
  const sigBoxBottomY = sigBoxTopY + sigBoxH;
  const sigNameBaseY = sigBoxBottomY + sigToNameGapPx + nameAscenderPx;

  for (let si = 0; si < signatories.length; si++) {
    const sig = signatories[si];
    const sigColX = sigColXs[si] ?? marginL + si * (SIG_RIGHT_COL_START_PX - marginL);

    if (si === 0 && closingSalutation) {
      canvas.drawText(closingSalutation, sigColX, sigStartY, 38, COL_BODY, false);
    }

    if (isDraft) {
      canvas.fillRect(sigColX, sigBoxTopY, sigBoxW, sigBoxH, COL_DRAFT_BG);
      canvas.strokeRect(sigColX, sigBoxTopY, sigBoxW, sigBoxH, 2, [203, 213, 225]);
      const draftLabel = "[Signature applied on approval]";
      const dlW = canvas.measureText(draftLabel, 29, false);
      canvas.drawText(
        draftLabel,
        sigColX + Math.max(16, Math.round((sigBoxW - dlW) / 2)),
        sigBoxTopY + Math.round(sigBoxH / 2) + 10,
        29,
        [100, 116, 139],
        false
      );
    } else if (sig.signatureDataUri) {
      canvas.drawPngImage(
        sig.signatureDataUri,
        sigColX,
        sigBoxTopY,
        sigBoxW,
        sigBoxH,
        1,
        false,
        true,
        "bottomLeft"
      );
    }

    let sy = sigNameBaseY;
    canvas.drawText(sig.name, sigColX, sy, 39, COL_NAVY, true);
    sy += 42;
    canvas.drawText(sig.designation, sigColX, sy, 33, COL_BODY, false);
    sy += 38;
    canvas.drawText(sig.line3, sigColX, sy, 33, COL_BODY, false);
    sy += 38;
    canvas.drawText(sig.line4, sigColX, sy, 33, COL_BODY, false);
  }

  // Bottom-right ~22 mm QR code + caption anchored cleanly above footer (only when QR supplied)
  const qrSize = 260;
  const qrX = marginL + contentW - qrSize;
  const qrY = footerRuleY - 405;
  if (!isDraft && qrDataUri) {
    canvas.drawPngImage(qrDataUri, qrX, qrY, qrSize, qrSize, 1, true);
    const capY = qrY + qrSize + 30;
    drawPlainWrapped(
      canvas,
      `Verify: ${verifyUrl || ""}`,
      qrX - 360,
      capY,
      qrSize + 360,
      25,
      30,
      COL_GREY,
      false,
      "right"
    );
    const refCapW = canvas.measureText(`Ref: ${displayRef}`, 25, false);
    canvas.drawText(`Ref: ${displayRef}`, marginL + contentW - refCapW, capY + 62, 25, COL_GREY, false);
  }
}

export function renderPagesToRgbBuffers(props: OfficialLetterPdfProps): Uint8Array[] {
  const {
    documentType,
    letterNo,
    issueDateFormatted,
    verifyUrl,
    qrDataUri,
    isDraft,
    company,
    signatories,
    template,
    salutation,
    fullNameOnly,
    pronoun,
    city,
    registerNumber,
    institution,
    degree,
    department,
    yearOfStudy,
    role,
    durationWeeks,
    startDateFormatted,
    endDateFormatted,
    modeLabel,
    isPaid,
    stipendAmount,
    showModeRow,
    showStipendRow,
    ndaRequired = true,
    bonafidePurpose,
    projectsText,
    projectSummary,
    performanceText,
    showPerformanceRow,
    conductText,
    designation,
    workLocation,
    dateOfJoiningFormatted,
    employmentType,
    annualCtcDigits,
    annualCtcWords,
    probationPeriod,
    noticePeriod,
    reportingTo,
    workingDaysHours,
    acceptByFormatted,
    salaryBreakupRows,
    employeeId,
    joiningDateFormatted,
    relievingDateFormatted,
    isCurrentEmployee,
  } = props;

  const fullName = [salutation?.trim(), fullNameOnly?.trim()].filter(Boolean).join(" ");
  const institutionFull =
    city?.trim() && institution?.trim()
      ? `${institution.trim()}, ${city.trim()}`
      : (institution || "").trim();
  const programmeDept = [degree?.trim(), department?.trim()].filter(Boolean).join(", ");
  const periodWeeksText = `${durationWeeks || 0} Weeks, commencing from ${startDateFormatted || ""}`;
  const rangePeriodText = `${startDateFormatted || ""} to ${endDateFormatted || ""}`;
  const pronounForms = getPronounForms(pronoun);
  const roleDisplay = role || designation || "";
  const roleArticle = indefiniteArticle(roleDisplay);

  const annexureSentence =
    salaryBreakupRows && salaryBreakupRows.length > 0
      ? "Your detailed salary structure is given in Annexure A. "
      : "";
  const employmentTenseClause = isCurrentEmployee
    ? "is currently employed with"
    : "was employed with";
  const employmentPeriodClause = isCurrentEmployee
    ? `since ${joiningDateFormatted || ""}`
    : `from ${joiningDateFormatted || ""} to ${relievingDateFormatted || ""}`;

  const ctcFormatted =
    annualCtcDigits !== undefined && annualCtcDigits !== null
      ? `Rs. ${Number(annualCtcDigits).toLocaleString("en-IN")}${
          annualCtcWords ? ` (${annualCtcWords})` : ""
        }`
      : "";

  const displayRef = isDraft ? "DRAFT (Unnumbered)" : letterNo;

  const vars: Record<string, string> = {
    companyNameHeader: company.companyNameHeader,
    companyNameBody: company.companyNameBody,
    cin: company.cin,
    registeredOfficeAddress: company.registeredOfficeAddress,
    salutation: salutation?.trim() || "",
    name: fullNameOnly?.trim() || "",
    fullName,
    fullStudentName: fullName,
    registerNumber: registerNumber || "",
    regNo: registerNumber || "",
    institution: institutionFull,
    city: city || "",
    degree: degree || "",
    department: department || "",
    yearOfStudy: yearOfStudy || "",
    role: roleDisplay,
    roleArticle,
    designation: designation || roleDisplay,
    durationWeeks: String(durationWeeks || ""),
    startDate: startDateFormatted || "",
    endDate: endDateFormatted || "",
    period: periodWeeksText,
    letterNo: displayRef,
    issueDate: issueDateFormatted,
    projectSummary: projectSummary || projectsText || "assigned engineering projects",
    conduct: conductText || "good",
    pronounSubj: pronounForms.subj,
    pronounObj: pronounForms.obj,
    pronounPoss: pronounForms.poss,
    employeeId: employeeId || "",
    joiningDate: joiningDateFormatted || dateOfJoiningFormatted || "",
    relievingDate: isCurrentEmployee ? "Till date" : relievingDateFormatted || "",
    employmentTenseClause,
    employmentPeriodClause,
    acceptBy: acceptByFormatted || "",
    annexureSentence,
    bonafidePurpose: bonafidePurpose || "official college academic records",
  };

  // Normalize any legacy "as a **{role}**" -> "as {roleArticle} **{role}**" dynamically
  const titleText = interpolateLetterTemplate(template.title, vars);
  const subjectText = interpolateLetterTemplate(template.subject, vars);
  const rawPara1 = cleanTemplateEscapes(template.para1)
    .replace(/\bas\s+a\s+\*\*\{role\}\*\*/gi, "as {roleArticle} **{role}**")
    .replace(/\bas\s+a\s+\{role\}/gi, "as {roleArticle} {role}");
  const para1Text = interpolateLetterTemplate(rawPara1, vars);
  const para2Text = interpolateLetterTemplate(template.para2, vars);
  const confText = interpolateLetterTemplate(template.confidentialityLine, vars);
  const noteText = interpolateLetterTemplate(template.noteLine, vars);
  const closingText = interpolateLetterTemplate(template.closingLine, vars);

  const marginL = 155;
  const contentW = DPI_300_WIDTH - 2 * marginL; // 2170

  // ─── Render Page 1 ───────────────────────────────────────────────────
  const p1 = new RasterCanvas();
  const ruleY = drawHeaderAndBackground(p1, props, displayRef, fullName);

  // Date left / Ref right (~6 mm below orange rule)
  let y = ruleY + 6 + 98;
  const dateLabel = `Date: ${issueDateFormatted}`;
  p1.drawText("Date:", marginL, y, 40, COL_DARK, true);
  p1.drawText(` ${issueDateFormatted}`, marginL + p1.measureText("Date:", 40, true), y, 40, COL_BODY, false);

  const refPrefixW = p1.measureText("Ref: ", 40, true);
  const refValW = p1.measureText(displayRef, 40, false);
  const refStartX = marginL + contentW - refPrefixW - refValW;
  p1.drawText("Ref: ", refStartX, y, 40, COL_DARK, true);
  p1.drawText(displayRef, refStartX + refPrefixW, y, 40, COL_BODY, false);
  void dateLabel;

  // Centered Bold Navy Title (~5 mm above and below)
  y += 118;
  const titleW = p1.measureText(titleText, 70, true);
  p1.drawText(titleText, marginL + (contentW - titleW) / 2, y, 70, COL_NAVY, true);
  y += 89;

  // Addressee Block
  const compactMode = documentType === "FULL_TIME_OFFER";
  const bodyFont = compactMode ? 38 : 41; // ~9.2-10 pt at 300 DPI
  const bodyLH = compactMode ? 48 : 54;

  if (documentType === "BONAFIDE_LETTER") {
    p1.drawText("To", marginL, y, bodyFont, COL_DARK, true);
    y += bodyLH;
    p1.drawText("The Principal / Head of the Department", marginL, y, bodyFont, COL_BODY, false);
    y += bodyLH - 4;
    y = drawPlainWrapped(p1, institutionFull, marginL, y, contentW, bodyFont, bodyLH - 4, COL_BODY, false);
    y += 16;
  } else if (documentType === "INTERNSHIP_OFFER") {
    p1.drawText("To", marginL, y, bodyFont, COL_DARK, true);
    y += bodyLH;
    p1.drawText(fullName, marginL, y, bodyFont, COL_BODY, false);
    y += bodyLH - 4;
    p1.drawText(`${yearOfStudy || ""} – ${programmeDept}`, marginL, y, bodyFont, COL_BODY, false);
    y += bodyLH - 4;
    y = drawPlainWrapped(p1, institutionFull, marginL, y, contentW, bodyFont, bodyLH - 4, COL_BODY, false);
    y += 16;
  } else if (documentType === "FULL_TIME_OFFER") {
    p1.drawText("To", marginL, y, bodyFont, COL_DARK, true);
    y += bodyLH - 4;
    p1.drawText(city ? `${fullName}, ${city}` : fullName, marginL, y, bodyFont, COL_BODY, false);
    y += bodyLH + 8;
  } else {
    p1.drawText("To Whom It May Concern", marginL, y, 44, COL_NAVY, true);
    y += 64;
  }

  if (
    documentType === "INTERNSHIP_OFFER" ||
    documentType === "FULL_TIME_OFFER" ||
    documentType === "BONAFIDE_LETTER"
  ) {
    y = drawPlainWrapped(p1, subjectText, marginL, y, contentW, bodyFont, bodyLH, COL_DARK, true);
    y += 14;
    const dearText = documentType === "BONAFIDE_LETTER" ? "Dear Sir/Madam," : `Dear ${fullName},`;
    p1.drawText(dearText, marginL, y, bodyFont, COL_BODY, false);
    y += bodyLH + 14;
  }

  // Para 1 (~3 mm paragraph spacing)
  y = drawParagraph(p1, para1Text, marginL, y, contentW, bodyFont, bodyLH, COL_BODY, true);
  y += 16;

  // Details Table (2 columns, #D9D9D9 border, #F5F6F8 label bg)
  let tableRows: Array<{ label: string; value: string }> = [];
  if (documentType === "INTERNSHIP_OFFER" || documentType === "BONAFIDE_LETTER") {
    tableRows = [
      { label: "Student Name", value: fullName },
      { label: "Register Number", value: registerNumber || "" },
      { label: "Institution", value: institutionFull },
      { label: "Programme / Department", value: `${degree || ""} – ${department || ""}` },
      { label: "Year of Study", value: yearOfStudy || "" },
      { label: "Role", value: roleDisplay },
      { label: "Internship Period", value: periodWeeksText },
    ];
    if (showModeRow && modeLabel) {
      tableRows.push({ label: "Mode", value: modeLabel });
    }
    if (showStipendRow) {
      tableRows.push({
        label: "Stipend",
        value:
          isPaid && Number(stipendAmount || 0) > 0
            ? `Rs. ${Number(stipendAmount).toLocaleString("en-IN")} / month`
            : "Unpaid",
      });
    }
  } else if (documentType === "FULL_TIME_OFFER") {
    tableRows = [
      { label: "Name", value: fullName },
      { label: "Designation", value: designation || "" },
      { label: "Department", value: department || "" },
      { label: "Work Location", value: workLocation || "Coimbatore" },
      { label: "Date of Joining", value: dateOfJoiningFormatted || "" },
      { label: "Employment Type", value: employmentType || "Full-time" },
      { label: "Annual CTC", value: ctcFormatted },
      { label: "Probation Period", value: probationPeriod || "6 Months" },
      { label: "Notice Period", value: noticePeriod || "60 Days" },
      { label: "Reporting To", value: reportingTo || "" },
      { label: "Working Days / Hours", value: workingDaysHours || "Monday to Saturday, 9:30 AM – 6:00 PM" },
    ];
  } else if (documentType === "INTERNSHIP_CERTIFICATE") {
    tableRows = [
      { label: "Name", value: fullName },
      { label: "Register Number", value: registerNumber || "" },
      { label: "Institution", value: institutionFull },
      { label: "Role", value: roleDisplay },
      { label: "Period", value: rangePeriodText },
      { label: "Duration", value: `${durationWeeks || 0} Weeks` },
      { label: "Project(s)", value: projectsText || projectSummary || "" },
    ];
    if (showPerformanceRow && performanceText) {
      tableRows.push({ label: "Performance", value: performanceText });
    }
  } else if (documentType === "EXPERIENCE_CERTIFICATE") {
    tableRows = [
      { label: "Name", value: fullName },
      { label: "Employee ID", value: employeeId || "" },
      { label: "Designation", value: designation || "" },
      { label: "Department", value: department || "" },
      { label: "Date of Joining", value: joiningDateFormatted || "" },
      {
        label: "Date of Relieving",
        value: isCurrentEmployee ? "Till date (Currently Employed)" : relievingDateFormatted || "",
      },
    ];
  }

  const labelColW = Math.round(contentW * 0.34); // 738 px
  const valColW = contentW - labelColW; // 1432 px
  const tblFont = compactMode ? 35 : 37;
  const tblLH = compactMode ? 43 : 46;
  const tblTopY = y;

  for (let ri = 0; ri < tableRows.length; ri++) {
    const row = tableRows[ri];
    const labelLines = layoutRichLines(p1, `**${row.label}**`, labelColW - 44, tblFont);
    const valLines = layoutRichLines(p1, row.value || "—", valColW - 44, tblFont);
    const linesCount = Math.max(labelLines.length, valLines.length, 1);
    const minRowH = compactMode ? 72 : 83; // ~7 mm standard row height at 300 DPI
    const rowH = Math.max(minRowH, linesCount * tblLH + (compactMode ? 18 : 24));

    p1.fillRect(marginL, y, labelColW, rowH, COL_TBL_LABEL_BG);
    p1.fillRect(marginL + labelColW, y, valColW, rowH, [255, 255, 255]);

    const baselineOffset = Math.round((rowH - (linesCount - 1) * tblLH) / 2 + tblFont * 0.34);
    drawParagraph(p1, `**${row.label}**`, marginL + 22, y + baselineOffset, labelColW - 44, tblFont, tblLH, COL_NAVY, false);
    drawPlainWrapped(p1, row.value || "—", marginL + labelColW + 22, y + baselineOffset, valColW - 44, tblFont, tblLH, COL_DARK, false);

    // Row divider + vertical divider
    p1.fillRect(marginL, y + rowH - 2, contentW, 2, COL_TBL_BORDER);
    p1.fillRect(marginL + labelColW, y, 2, rowH, COL_TBL_BORDER);
    y += rowH;
  }
  p1.strokeRect(marginL, tblTopY, contentW, y - tblTopY, 3, COL_TBL_BORDER);
  y += compactMode ? 44 : 52;

  if (para2Text.trim()) {
    y = drawParagraph(p1, para2Text, marginL, y, contentW, bodyFont, bodyLH, COL_BODY, true);
    y += 14;
  }
  if ((documentType === "FULL_TIME_OFFER" || (ndaRequired && confText.trim())) && confText.trim()) {
    y = drawParagraph(p1, confText, marginL, y, contentW, bodyFont, bodyLH, COL_BODY, true);
    y += 14;
  }
  if (noteText.trim()) {
    y = drawParagraph(p1, noteText, marginL, y, contentW, bodyFont, bodyLH, COL_BODY, true);
    y += 14;
  }
  if (closingText.trim()) {
    y = drawParagraph(p1, closingText, marginL, y, contentW, bodyFont, bodyLH, COL_BODY, true);
    y += 14;
  }

  // ─── Signatories (~14 mm after last paragraph) & Bottom-Right QR Block ─────
  const footerRuleY = 3215;
  drawSignatoriesAndQr(p1, {
    marginL,
    contentW,
    yAfterBody: y,
    footerRuleY,
    signatories,
    isDraft,
    qrDataUri,
    verifyUrl,
    displayRef,
  });

  drawFooter(p1, props, displayRef, fullName);

  const pages: Uint8Array[] = [p1.data];

  // Optional Annexure A (FULL_TIME_OFFER only when salary breakup rows are entered)
  if (
    documentType === "FULL_TIME_OFFER" &&
    Array.isArray(salaryBreakupRows) &&
    salaryBreakupRows.length > 0
  ) {
    const p2 = new RasterCanvas();
    const ruleY2 = drawHeaderAndBackground(p2, props, displayRef, fullName);
    let y2 = ruleY2 + 52;
    p2.drawText(`Date: ${issueDateFormatted}`, marginL, y2, 40, COL_BODY, false);
    const rW2 = p2.measureText(`Ref: ${displayRef}`, 40, false);
    p2.drawText(`Ref: ${displayRef}`, marginL + contentW - rW2, y2, 40, COL_BODY, false);
    y2 += 90;

    const annexTitle = "ANNEXURE A – COMPENSATION STRUCTURE";
    const atW = p2.measureText(annexTitle, 64, true);
    p2.drawText(annexTitle, marginL + (contentW - atW) / 2, y2, 64, COL_NAVY, true);
    y2 += 70;

    y2 = drawParagraph(
      p2,
      `Compensation breakup for **${fullName}** (${designation || ""}) at ${company.companyNameBody}:`,
      marginL,
      y2,
      contentW,
      40,
      52,
      COL_BODY,
      false
    );
    y2 += 24;

    const c1W = Math.round(contentW * 0.5);
    const c2W = Math.round(contentW * 0.25);
    const c3W = contentW - c1W - c2W;
    const tTop2 = y2;

    p2.fillRect(marginL, y2, contentW, 68, COL_TBL_LABEL_BG);
    p2.drawText("Component", marginL + 22, y2 + 46, 37, COL_NAVY, true);
    p2.drawText("Monthly (Rs.)", marginL + c1W + 22, y2 + 46, 37, COL_NAVY, true);
    p2.drawText("Annual (Rs.)", marginL + c1W + c2W + 22, y2 + 46, 37, COL_NAVY, true);
    p2.fillRect(marginL, y2 + 66, contentW, 2, COL_TBL_BORDER);
    y2 += 68;

    for (const sr of salaryBreakupRows) {
      p2.fillRect(marginL, y2, contentW, 64, [255, 255, 255]);
      p2.drawText(sr.component, marginL + 22, y2 + 44, 36, COL_DARK, false);
      p2.drawText(
        Number(sr.monthlyRupees || 0).toLocaleString("en-IN"),
        marginL + c1W + 22,
        y2 + 44,
        36,
        COL_DARK,
        false
      );
      p2.drawText(
        Number(sr.annualRupees || 0).toLocaleString("en-IN"),
        marginL + c1W + c2W + 22,
        y2 + 44,
        36,
        COL_DARK,
        false
      );
      p2.fillRect(marginL, y2 + 62, contentW, 2, COL_TBL_BORDER);
      y2 += 64;
    }
    p2.fillRect(marginL + c1W, tTop2, 2, y2 - tTop2, COL_TBL_BORDER);
    p2.fillRect(marginL + c1W + c2W, tTop2, 2, y2 - tTop2, COL_TBL_BORDER);
    p2.strokeRect(marginL, tTop2, contentW, y2 - tTop2, 3, COL_TBL_BORDER);

    drawFooter(p2, props, displayRef, fullName);
    pages.push(p2.data);
  }

  return pages;
}

function pdfDateString(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    `D:${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}` +
    `${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`
  );
}

export function buildFlattenedImageOnlyPdfFromPages(
  pagesRgb: Uint8Array[],
  meta: { title: string; author: string; subject: string }
): Buffer {
  const compressedPages = pagesRgb.map((rgb) => zlib.deflateSync(rgb, { level: 6 }));
  const cleanTitle = meta.title.replace(/[()\\]/g, "");
  const cleanAuthor = meta.author.replace(/[()\\]/g, "");
  const cleanSubject = meta.subject.replace(/[()\\]/g, "");

  const pageCount = compressedPages.length;
  const pageKids: string[] = [];
  for (let i = 0; i < pageCount; i++) {
    pageKids.push(`${4 + i * 3} 0 R`);
  }

  const parts: Buffer[] = [Buffer.from("%PDF-1.7\n%\xE2\xE3\xCF\xD3\n", "latin1")];
  const offsets: number[] = [];
  let cursor = parts[0].length;

  const pushObj = (objNum: number, bodyChunks: Buffer[]) => {
    offsets[objNum] = cursor;
    const head = Buffer.from(`${objNum} 0 obj\n`, "ascii");
    const tail = Buffer.from("\nendobj\n", "ascii");
    parts.push(head, ...bodyChunks, tail);
    cursor += head.length + tail.length + bodyChunks.reduce((s, b) => s + b.length, 0);
  };

  pushObj(1, [Buffer.from("<<\n/Type /Catalog\n/Pages 2 0 R\n>>", "ascii")]);
  pushObj(2, [Buffer.from(`<<\n/Type /Pages\n/Kids [${pageKids.join(" ")}]\n/Count ${pageCount}\n>>`, "ascii")]);
  pushObj(3, [
    Buffer.from(
      `<<\n/Title (${cleanTitle})\n/Author (${cleanAuthor})\n/Subject (${cleanSubject})\n/Creator (Tamizh Tech ERP)\n/Producer (Tamizh Tech ERP 300-DPI Image Flattener)\n/CreationDate (${pdfDateString(new Date())})\n>>`,
      "latin1"
    ),
  ]);

  for (let i = 0; i < pageCount; i++) {
    const pageObjNum = 4 + i * 3;
    const contentObjNum = pageObjNum + 1;
    const imgObjNum = pageObjNum + 2;
    const contentCmd = `q\n${A4_PT_WIDTH} 0 0 ${A4_PT_HEIGHT} 0 0 cm\n/Im1 Do\nQ\n`;
    const compressedImg = compressedPages[i];

    pushObj(pageObjNum, [
      Buffer.from(
        `<<\n/Type /Page\n/Parent 2 0 R\n/MediaBox [0 0 ${A4_PT_WIDTH} ${A4_PT_HEIGHT}]\n/Resources << /XObject << /Im1 ${imgObjNum} 0 R >> >>\n/Contents ${contentObjNum} 0 R\n>>`,
        "ascii"
      ),
    ]);

    pushObj(contentObjNum, [
      Buffer.from(
        `<<\n/Length ${Buffer.byteLength(contentCmd, "ascii")}\n>>\nstream\n${contentCmd}\nendstream`,
        "ascii"
      ),
    ]);

    pushObj(imgObjNum, [
      Buffer.from(
        `<<\n/Type /XObject\n/Subtype /Image\n/Width ${DPI_300_WIDTH}\n/Height ${DPI_300_HEIGHT}\n/ColorSpace /DeviceRGB\n/BitsPerComponent 8\n/Filter /FlateDecode\n/Length ${compressedImg.length}\n>>\nstream\n`,
        "ascii"
      ),
      compressedImg,
      Buffer.from("\nendstream", "ascii"),
    ]);
  }

  const totalObjs = 4 + pageCount * 3;
  const xrefStart = cursor;
  const xrefLines = [`xref\n0 ${totalObjs}\n0000000000 65535 f \n`];
  for (let n = 1; n < totalObjs; n++) {
    xrefLines.push(`${String(offsets[n]).padStart(10, "0")} 00000 n \n`);
  }

  const fileId = crypto.randomBytes(16).toString("hex");
  const trailer =
    `trailer\n<<\n/Size ${totalObjs}\n/Root 1 0 R\n/Info 3 0 R\n/ID [<${fileId}> <${fileId}>]\n>>\n` +
    `startxref\n${xrefStart}\n%%EOF\n`;

  parts.push(Buffer.from(xrefLines.join("") + trailer, "ascii"));
  return Buffer.concat(parts);
}

/**
 * Generates an image-only PDF (zero /Font objects, zero BT/Tj extractable text)
 * with 300 DPI (2480x3508) FlateDecode RGB raster images and PDF metadata.
 */
export function buildFlattenedImageOnlyPdf(props: OfficialLetterPdfProps): Buffer {
  const pagesRgb = renderPagesToRgbBuffers(props);
  const displayRef = props.isDraft ? "DRAFT" : props.letterNo;
  return buildFlattenedImageOnlyPdfFromPages(pagesRgb, {
    title: `${cleanTemplateEscapes(props.template.title)} - ${displayRef}`,
    author: props.company.companyNameBody,
    subject: displayRef,
  });
}

/**
 * Renders a free-form manually authored center document onto the exact official letterhead
 * (identical corporate header, orange rule, guilloche weave, registered office footer, and signatures).
 */
export function renderCustomLetterheadToRgbBuffers(
  props: CustomLetterheadPdfProps
): Uint8Array[] {
  const {
    company,
    logoDataUri,
    signatories,
    issueDateFormatted,
    refNo,
    recipientBlock,
    title,
    subject,
    salutation,
    bodyContent,
    closingLine,
    isDraft,
    includeQr = false,
    verifyUrl,
    verifyBaseUrl,
    qrDataUri,
  } = props;

  const displayRef = isDraft ? "DRAFT (Unnumbered)" : refNo?.trim() || "TTPL/LTR";
  const recipientFirstLine =
    (recipientBlock || "")
      .split(/\r?\n/)
      .map((s) => s.trim())
      .find(Boolean) ||
    title?.trim() ||
    company.companyNameBody;

  const cleanVerifyBase = (verifyBaseUrl || "https://tamizhtech-erp.vercel.app").replace(/\/+$/, "");
  const headerFooterProps: LetterHeaderFooterProps = {
    company,
    logoDataUri,
    isDraft,
    verifyUrl,
    includeVerifyLine: Boolean(includeQr) || isDraft,
    customVerifyLine:
      !isDraft && !includeQr
        ? `Verify at ${cleanVerifyBase}/people-public/verify using Ref No. ${displayRef}`
        : undefined,
  };

  const marginL = 155;
  const footerRuleY = 3215;
  const maxBodyY = footerRuleY - 120;
  const pages: RasterCanvas[] = [];

  const createPage = () => {
    const c = new RasterCanvas();
    const ruleY = drawHeaderAndBackground(c, headerFooterProps, displayRef, recipientFirstLine);
    pages.push(c);
    return { c, contentW: c.width - 2 * marginL, startY: ruleY + 71 };
  };

  let { c: cur, contentW, startY: y } = createPage();

  const ensureSpace = (neededPx: number) => {
    if (y + neededPx > maxBodyY) {
      drawFooter(cur, headerFooterProps, displayRef, recipientFirstLine);
      const next = createPage();
      cur = next.c;
      contentW = next.contentW;
      y = next.startY;
    }
  };

  // Date (left) + Ref (right: DRAFT (Unnumbered) in preview, real TTPL/LTR or TTPL/CERT on download)
  const datePrefixW = cur.measureText("Date: ", 40, true);
  cur.drawText("Date: ", marginL, y, 40, COL_DARK, true);
  cur.drawText(issueDateFormatted, marginL + datePrefixW, y, 40, COL_BODY, false);

  const refPrefixW = cur.measureText("Ref: ", 40, true);
  const refValW = cur.measureText(displayRef, 40, false);
  const refStartX = marginL + contentW - refPrefixW - refValW;
  cur.drawText("Ref: ", refStartX, y, 40, COL_DARK, true);
  cur.drawText(displayRef, refStartX + refPrefixW, y, 40, COL_BODY, false);
  y += 88;

  // Optional Centered Title
  if (title?.trim()) {
    const cleanT = cleanTemplateEscapes(title.trim());
    const tW = cur.measureText(cleanT, 64, true);
    if (tW <= contentW) {
      cur.drawText(cleanT, marginL + (contentW - tW) / 2, y, 64, COL_NAVY, true);
      y += 90;
    } else {
      y = drawPlainWrapped(cur, cleanT, marginL, y, contentW, 56, 68, COL_NAVY, true, "center");
      y += 30;
    }
  }

  const bodyFont = 41;
  const bodyLH = 54;

  // Optional Recipient "To" Block
  if (recipientBlock?.trim()) {
    ensureSpace(bodyLH * 2);
    cur.drawText("To", marginL, y, bodyFont, COL_DARK, true);
    y += bodyLH;
    for (const line of recipientBlock.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed) {
        y += 18;
        continue;
      }
      ensureSpace(bodyLH + 20);
      y = drawPlainWrapped(cur, trimmed, marginL, y, contentW, bodyFont, bodyLH - 4, COL_BODY, false);
    }
    y += 20;
  }

  // Optional Subject
  if (subject?.trim()) {
    ensureSpace(bodyLH * 2);
    const subjLine = /^subject\b/i.test(subject.trim())
      ? subject.trim()
      : `Subject: ${subject.trim()}`;
    y = drawPlainWrapped(cur, subjLine, marginL, y, contentW, bodyFont, bodyLH, COL_DARK, true);
    y += 18;
  }

  // Optional Salutation
  if (salutation?.trim()) {
    ensureSpace(bodyLH + 20);
    cur.drawText(salutation.trim(), marginL, y, bodyFont, COL_BODY, false);
    y += bodyLH + 14;
  }

  // Manual Center Body (blank lines separate paragraphs; single newlines force line breaks; **bold** supported)
  const paragraphs = bodyContent
    .replace(/\r\n/g, "\n")
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  for (const para of paragraphs) {
    const subLines = para.split("\n");
    for (const sub of subLines) {
      const t = sub.trim();
      if (!t) continue;
      const approxLines = Math.max(1, Math.ceil(t.length / 78));
      ensureSpace(approxLines * bodyLH + 20);
      y = drawParagraph(cur, t, marginL, y, contentW, bodyFont, bodyLH, COL_BODY, true);
    }
    y += 22;
  }

  // Ensure signature block (~440 px height) fits cleanly above footer on last page
  const sigNeededPx = signatories.length > 0 || (includeQr && qrDataUri) ? 440 : 80;
  if (y + sigNeededPx > footerRuleY) {
    drawFooter(cur, headerFooterProps, displayRef, recipientFirstLine);
    const next = createPage();
    cur = next.c;
    contentW = next.contentW;
    y = next.startY;
  }

  drawSignatoriesAndQr(cur, {
    marginL,
    contentW,
    yAfterBody: y,
    footerRuleY,
    signatories,
    isDraft,
    closingSalutation:
      signatories.length > 0 ? closingLine?.trim() || "Yours sincerely," : "",
    qrDataUri: includeQr ? qrDataUri : undefined,
    verifyUrl: includeQr ? verifyUrl : undefined,
    displayRef,
  });

  drawFooter(cur, headerFooterProps, displayRef, recipientFirstLine);
  return pages.map((p) => p.data);
}

export function buildCustomLetterheadPdf(props: CustomLetterheadPdfProps): Buffer {
  const pagesRgb = renderCustomLetterheadToRgbBuffers(props);
  const titleStr = props.title?.trim() || props.subject?.trim() || "Tamizh Tech Letterhead";
  return buildFlattenedImageOnlyPdfFromPages(pagesRgb, {
    title: cleanTemplateEscapes(titleStr),
    author: props.company.companyNameBody,
    subject: props.refNo?.trim() || "Official Letter",
  });
}
