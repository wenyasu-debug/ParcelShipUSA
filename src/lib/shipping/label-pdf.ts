import { PDFDocument, type PDFPage, StandardFonts, degrees, rgb } from "pdf-lib";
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

function decodeB64(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function sniff(bytes: Uint8Array): "pdf" | "png" | "gif" | null {
  if (bytes.length >= 4 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) return "pdf";
  if (bytes.length >= 4 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "png";
  if (bytes.length >= 3 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) return "gif";
  return null;
}

/** EasyPost prints its name above the USPS barcode. Cover that word only. */
export async function hideEasyPostOnUsps(png: Uint8Array): Promise<Uint8Array> {
  if (typeof document === "undefined") return png;
  const url = URL.createObjectURL(new Blob([new Uint8Array(png)], { type: "image/png" }));
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("Could not read the label"));
      image.src = url;
    });
    if (img.height <= img.width || Math.abs(img.width / img.height - 4 / 6) > 0.04) return png;
    const canvas = document.createElement("canvas");
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return png;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, 0, 0);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(
      Math.round(img.width * (1034 / 1200)),
      Math.round(img.height * (30 / 1800)),
      Math.round(img.width * ((1192 - 1034) / 1200)),
      Math.round(img.height * ((100 - 30) / 1800)),
    );
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not encode the label"))), "image/png");
    });
    return new Uint8Array(await blob.arrayBuffer());
  } catch {
    return png;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function isLetterWrapper(width: number, height: number): boolean {
  const letter =
    (Math.abs(width - 612) < 12 && Math.abs(height - 792) < 12) ||
    (Math.abs(width - 792) < 12 && Math.abs(height - 612) < 12);
  return letter;
}

/** EasyPost's USPS PDF is a letter page with the label plus an EasyPost logo. Use the logo-free label instead. */
async function carrierPdfPage(bytes: Uint8Array): Promise<PDFDocument | null> {
  const src = await PDFDocument.load(bytes);
  const size = src.getPages()[0]?.getSize();
  if (!size || isLetterWrapper(size.width, size.height)) return null;
  return src;
}

function carrierFiles(payload: LabelPayload): { pdf: Uint8Array | null; png: Uint8Array | null } {
  const pdfRaw = payload.labelPdfBase64 ? decodeB64(payload.labelPdfBase64) : null;
  const imageRaw = payload.labelImageBase64 ? decodeB64(payload.labelImageBase64) : null;
  const pdf = pdfRaw && sniff(pdfRaw) === "pdf" ? pdfRaw : imageRaw && sniff(imageRaw) === "pdf" ? imageRaw : null;
  const png = imageRaw && sniff(imageRaw) === "png" ? imageRaw : null;
  return { pdf, png };
}

/** Fit a carrier label into a box. Rotate only when portrait must sit in a landscape box, without redrawing the barcode. */
function placeBox(
  srcW: number,
  srcH: number,
  box: { x: number; y: number; w: number; h: number },
): { x: number; y: number; width: number; height: number; rotate?: ReturnType<typeof degrees> } {
  const turn = srcW > srcH !== box.w > box.h;
  const fitW = turn ? box.h : box.w;
  const fitH = turn ? box.w : box.h;
  const scale = Math.min(fitW / srcW, fitH / srcH);
  const drawW = srcW * scale;
  const drawH = srcH * scale;
  if (!turn) {
    return {
      x: box.x + (box.w - drawW) / 2,
      y: box.y + (box.h - drawH) / 2,
      width: drawW,
      height: drawH,
    };
  }
  const visualW = drawH;
  const visualH = drawW;
  const left = box.x + (box.w - visualW) / 2;
  const bottom = box.y + (box.h - visualH) / 2;
  return {
    x: left + visualW,
    y: bottom,
    width: drawW,
    height: drawH,
    rotate: degrees(90),
  };
}

async function drawCarrier(
  pdf: PDFDocument,
  page: PDFPage,
  payload: LabelPayload,
  box: { x: number; y: number; w: number; h: number },
): Promise<boolean> {
  const files = carrierFiles(payload);
  if (files.pdf) {
    const src = await carrierPdfPage(files.pdf);
    if (src) {
      const embedded = await pdf.embedPage(src.getPages()[0]!);
      page.drawPage(embedded, placeBox(embedded.width, embedded.height, box));
      return true;
    }
  }
  if (files.png) {
    const embedded = await pdf.embedPng(await hideEasyPostOnUsps(files.png));
    page.drawImage(embedded, placeBox(embedded.width, embedded.height, box));
    return true;
  }
  return false;
}

/** Rotate a 4×6 portrait PNG 90° clockwise into a 6×4 landscape PNG. Used only when no carrier file exists. */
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

/** Thermal 4×6 PDF — one label per page, full bleed. Carrier PDFs are copied, not redrawn. */
export async function buildThermalPdf(
  items: { payload: LabelPayload; weightOz?: number }[],
  settings: LabelSettings = DEFAULT_LABEL_SETTINGS,
): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  for (const item of items) {
    const files = carrierFiles(item.payload);
    if (files.pdf) {
      const src = await carrierPdfPage(files.pdf);
      const size = src?.getPages()[0]?.getSize();
      const native =
        size &&
        Math.abs(size.width - FOUR_BY_SIX.w) < 8 &&
        Math.abs(size.height - FOUR_BY_SIX.h) < 8;
      if (src && native) {
        const [copied] = await pdf.copyPages(src, [0]);
        pdf.addPage(copied);
        continue;
      }
    }
    const page = pdf.addPage([FOUR_BY_SIX.w, FOUR_BY_SIX.h]);
    const placed = await drawCarrier(pdf, page, item.payload, {
      x: 0,
      y: 0,
      w: FOUR_BY_SIX.w,
      h: FOUR_BY_SIX.h,
    });
    if (placed) continue;
    const png = await rasterizeLabelPng(item.payload, item.weightOz, settings);
    const image = await pdf.embedPng(png);
    page.drawImage(image, { x: 0, y: 0, width: FOUR_BY_SIX.w, height: FOUR_BY_SIX.h });
  }
  return pdf.save();
}

/** US Letter portrait. The carrier 4×6 is turned landscape on the top half without resampling. */
export async function buildLetterHalfPdf(
  items: { payload: LabelPayload; weightOz?: number }[],
  settings: LabelSettings = DEFAULT_LABEL_SETTINGS,
): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  for (const item of items) {
    const page = pdf.addPage([LETTER_PORTRAIT.w, LETTER_PORTRAIT.h]);
    const box = {
      x: (LETTER_PORTRAIT.w - LABEL_LANDSCAPE.w) / 2,
      y: LETTER_PORTRAIT.h - 18 - LABEL_LANDSCAPE.h,
      w: LABEL_LANDSCAPE.w,
      h: LABEL_LANDSCAPE.h,
    };
    const placed = await drawCarrier(pdf, page, item.payload, box);
    if (!placed) {
      const png = await rotatePngLandscape(await rasterizeLabelPng(item.payload, item.weightOz, settings));
      const image = await pdf.embedPng(png);
      const scale = Math.min((LETTER_PORTRAIT.w - 36) / LABEL_LANDSCAPE.w, (HALF_SHEET - 28) / LABEL_LANDSCAPE.h, 1);
      const drawW = LABEL_LANDSCAPE.w * scale;
      const drawH = LABEL_LANDSCAPE.h * scale;
      page.drawImage(image, {
        x: (LETTER_PORTRAIT.w - drawW) / 2,
        y: LETTER_PORTRAIT.h - 18 - drawH,
        width: drawW,
        height: drawH,
      });
    }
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
