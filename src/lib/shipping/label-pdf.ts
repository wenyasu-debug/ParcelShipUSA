import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { renderLabelSvg } from "./label-svg";
import { DEFAULT_LABEL_SETTINGS, type LabelSettings } from "./label-templates";
import type { LabelPayload } from "./types";

const PT = 72;
const FOUR_BY_SIX = { w: 4 * PT, h: 6 * PT };
/** Letter portrait: 8.5in × 11in. The 4×6 label is turned landscape (6×4) on the top half. */
const LETTER_PORTRAIT = { w: 8.5 * PT, h: 11 * PT };
const HALF_SHEET = LETTER_PORTRAIT.h / 2;
const LABEL_LANDSCAPE = { w: 6 * PT, h: 4 * PT };

function labelSrc(
  payload: LabelPayload,
  weightOz?: number,
  settings: LabelSettings = DEFAULT_LABEL_SETTINGS,
): { url: string; revoke: boolean } {
  if (payload.labelImageBase64 && payload.labelImageFormat !== "ZPL") {
    const mime = payload.labelImageFormat === "PNG" ? "image/png" : "image/gif";
    return { url: `data:${mime};base64,${payload.labelImageBase64}`, revoke: false };
  }
  const svg = renderLabelSvg(payload, weightOz, settings);
  return {
    url: URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" })),
    revoke: true,
  };
}

export async function rasterizeLabelPng(
  payload: LabelPayload,
  weightOz?: number,
  settings: LabelSettings = DEFAULT_LABEL_SETTINGS,
): Promise<Uint8Array> {
  const src = labelSrc(payload, weightOz, settings);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("Could not render label"));
      image.src = src.url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = 2400;
    canvas.height = 3600;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Could not render label");
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not encode PNG"))), "image/png");
    });
    return new Uint8Array(await blob.arrayBuffer());
  } finally {
    if (src.revoke) URL.revokeObjectURL(src.url);
  }
}

async function embedLabel(pdf: PDFDocument, png: Uint8Array) {
  return pdf.embedPng(png);
}

/** Rotate a 4×6 portrait PNG 90° clockwise into a 6×4 landscape PNG. */
async function rotatePngLandscape(png: Uint8Array): Promise<Uint8Array> {
  const blob = new Blob([new Uint8Array(png)], { type: "image/png" });
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("Could not rotate label"));
      image.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = img.height;
    canvas.height = img.width;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Could not rotate label");
    ctx.imageSmoothingEnabled = false;
    ctx.translate(canvas.width, 0);
    ctx.rotate(Math.PI / 2);
    ctx.drawImage(img, 0, 0);
    const out = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not encode PNG"))), "image/png");
    });
    return new Uint8Array(await out.arrayBuffer());
  } finally {
    URL.revokeObjectURL(url);
  }
}

function carrierPng(payload: LabelPayload): Uint8Array | null {
  if (!payload.labelImageBase64 || payload.labelImageFormat !== "PNG") return null;
  const binary = atob(payload.labelImageBase64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** Thermal 4×6 PDF — one label per page, full bleed. */
export async function buildThermalPdf(
  items: { payload: LabelPayload; weightOz?: number }[],
  settings: LabelSettings = DEFAULT_LABEL_SETTINGS,
): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  for (const item of items) {
    const png = carrierPng(item.payload) ?? (await rasterizeLabelPng(item.payload, item.weightOz, settings));
    const image = await embedLabel(pdf, png);
    const page = pdf.addPage([FOUR_BY_SIX.w, FOUR_BY_SIX.h]);
    page.drawImage(image, { x: 0, y: 0, width: FOUR_BY_SIX.w, height: FOUR_BY_SIX.h });
  }
  return pdf.save();
}

/** US Letter portrait. The 4×6 label is rotated landscape on the top half-sheet. */
export async function buildLetterHalfPdf(
  items: { payload: LabelPayload; weightOz?: number }[],
  settings: LabelSettings = DEFAULT_LABEL_SETTINGS,
): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  for (const item of items) {
    const png = await rotatePngLandscape(await rasterizeLabelPng(item.payload, item.weightOz, settings));
    const image = await embedLabel(pdf, png);
    const page = pdf.addPage([LETTER_PORTRAIT.w, LETTER_PORTRAIT.h]);
    const maxW = LETTER_PORTRAIT.w - 36;
    const maxH = HALF_SHEET - 28;
    const scale = Math.min(maxW / LABEL_LANDSCAPE.w, maxH / LABEL_LANDSCAPE.h, 1);
    const drawW = LABEL_LANDSCAPE.w * scale;
    const drawH = LABEL_LANDSCAPE.h * scale;
    const x = (LETTER_PORTRAIT.w - drawW) / 2;
    const y = LETTER_PORTRAIT.h - 18 - drawH;
    page.drawImage(image, { x, y, width: drawW, height: drawH });
    page.drawLine({
      start: { x: 24, y: HALF_SHEET },
      end: { x: LETTER_PORTRAIT.w - 24, y: HALF_SHEET },
      thickness: 0.7,
      dashArray: [5, 4],
      color: rgb(0.15, 0.15, 0.15),
    });
    const note = "FOLD / CUT  ·  portrait paper  ·  landscape label on the top half";
    const noteWidth = font.widthOfTextAtSize(note, 8);
    page.drawText(note, {
      x: (LETTER_PORTRAIT.w - noteWidth) / 2,
      y: HALF_SHEET - 16,
      size: 8,
      font,
      color: rgb(0.25, 0.25, 0.25),
    });
  }
  return pdf.save();
}

export function pdfObjectUrl(bytes: Uint8Array): string {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return URL.createObjectURL(new Blob([copy], { type: "application/pdf" }));
}

export function savePdfBytes(filename: string, bytes: Uint8Array) {
  const url = pdfObjectUrl(bytes);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export async function download4x6Pdf(
  items: { payload: LabelPayload; weightOz?: number }[],
  filename: string,
  settings: LabelSettings = DEFAULT_LABEL_SETTINGS,
) {
  savePdfBytes(filename, await buildThermalPdf(items, settings));
}

export async function downloadLetterHalfPdf(
  items: { payload: LabelPayload; weightOz?: number }[],
  filename: string,
  settings: LabelSettings = DEFAULT_LABEL_SETTINGS,
) {
  savePdfBytes(filename, await buildLetterHalfPdf(items, settings));
}

export function printLetterHalfSheet() {
  document.getElementById("waybill-thermal-print")?.remove();
  document.body.classList.remove("print-4x6");
  document.body.classList.add("print-letter");
  let style = document.getElementById("waybill-letter-print");
  if (!style) {
    style = document.createElement("style");
    style.id = "waybill-letter-print";
    style.textContent = `@media print {
      @page { size: letter portrait; margin: 0; }
      html, body { margin: 0; height: auto; }
      body.print-letter .print-root,
      body.print-letter .letter-landscape-frame { height: 11in; overflow: hidden; }
      body.print-letter .break-after-page:last-child { break-after: auto; page-break-after: auto; }
    }`;
    document.head.appendChild(style);
  }
  const done = () => {
    document.body.classList.remove("print-letter");
    style?.remove();
    window.removeEventListener("afterprint", done);
  };
  window.addEventListener("afterprint", done);
  window.print();
}

export function printThermal4x6() {
  document.getElementById("waybill-letter-print")?.remove();
  document.body.classList.remove("print-letter");
  document.body.classList.add("print-4x6");
  let style = document.getElementById("waybill-thermal-print");
  if (!style) {
    style = document.createElement("style");
    style.id = "waybill-thermal-print";
    style.textContent = "@media print { @page { size: 4in 6in; margin: 0; } }";
    document.head.appendChild(style);
  }
  const done = () => {
    document.body.classList.remove("print-4x6");
    style?.remove();
    window.removeEventListener("afterprint", done);
  };
  window.addEventListener("afterprint", done);
  window.print();
}
