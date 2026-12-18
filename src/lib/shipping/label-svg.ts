import { COMPANY_NAME, COMPANY_SHORT, PRODUCT_NAME } from "@/lib/brand";
import {
  DEFAULT_LABEL_SETTINGS,
  type LabelSettings,
} from "./label-templates";
import { labelView } from "./label-view";
import type { LabelPayload } from "./types";

function esc(s: string): string {
  return s.replace(/[&<>"]/g, (ch) => {
    if (ch === "&") return "&" + "amp;";
    if (ch === "<") return "&" + "lt;";
    if (ch === ">") return "&" + "gt;";
    return "&" + "quot;";
  });
}

function tspans(lines: string[], x: number, startY: number, dy: number): string {
  return lines
    .map((l, i) => `<tspan x="${x}" y="${startY + i * dy}">${esc(l)}</tspan>`)
    .join("");
}

function maxiSvg(dots: boolean[][], x: number, y: number, size: number): string {
  const circles = dots
    .flatMap((row, r) =>
      row.flatMap((on, c) =>
        on ? `<circle cx="${c + 0.5}" cy="${r + 0.5}" r="0.38" fill="#111"/>` : [],
      ),
    )
    .join("");
  return `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="0 0 15 15">${circles}</svg>`;
}

const LOGO_MARK = `<path fill="#efece4" fill-rule="evenodd" d="M6 3.2h20A4.8 4.8 0 0 1 30.8 8v16A4.8 4.8 0 0 1 26 28.8H6A4.8 4.8 0 0 1 1.2 24V8A4.8 4.8 0 0 1 6 3.2Zm1.6 5.4v14.8h16.8V8.6H7.6ZM10.4 12h11.2v1.7H10.4Zm0 3.6h7.8v1.7h-7.8zm0 3.6h11.2v1.7H10.4Zm11.2-1.2 4 2.4-4 2.4v-1.5h-2v-1.8h2z"/>`;

function wrap(inner: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 600" width="400" height="600">
  <rect width="400" height="600" fill="#fff"/>
  ${inner}
</svg>`;
}

export function renderLabelSvg(
  payload: LabelPayload,
  weightOz?: number,
  settings: LabelSettings = DEFAULT_LABEL_SETTINGS,
): string {
  const v = labelView(payload, weightOz);
  const footer = esc(settings.footer);
  const maxi = settings.showMaxicode ? maxiSvg(v.dots, 292, 88, 88) : "";
  const from = settings.showFrom
    ? `<text x="20" y="464" font-family="ui-sans-serif, system-ui, Arial, sans-serif" font-size="11" fill="#111">${tspans(v.fromLines, 20, 464, 13)}</text>`
    : "";

  if (settings.template === "ups") {
    return wrap(`
  <rect width="400" height="78" fill="#111"/>
  <text x="16" y="28" font-family="Arial, Helvetica, sans-serif" font-size="12" font-weight="700" letter-spacing="2.2" fill="#fff">UPS</text>
  <text x="16" y="58" font-family="Arial, Helvetica, sans-serif" font-size="24" font-weight="700" fill="#fff">${esc(v.serviceUpper)}</text>
  <text x="16" y="102" font-family="ui-monospace, Menlo, monospace" font-size="14" font-weight="700" letter-spacing="1.1" fill="#111">${esc(v.tracking)}</text>
  <text x="16" y="126" font-family="Arial, Helvetica, sans-serif" font-size="10" font-weight="700" letter-spacing="1.4" fill="#111">SHIP TO</text>
  <text font-family="Arial, Helvetica, sans-serif" font-size="16" font-weight="700" fill="#111">${tspans(v.toLines, 16, 148, 18)}</text>
  ${maxiSvg(v.dots, 300, 112, 88)}
  <text x="200" y="268" text-anchor="middle" font-family="ui-monospace, Menlo, monospace" font-size="14" font-weight="700" letter-spacing="1.2" fill="#111">${esc(v.route)}</text>
  <svg x="12" y="276" width="376" height="128" viewBox="0 0 400 128"><path d="${v.barcodeWide}" fill="#111" shape-rendering="crispEdges"/></svg>
  <text x="200" y="420" text-anchor="middle" font-family="ui-monospace, Menlo, monospace" font-size="12" letter-spacing="1" fill="#111">${esc(v.tracking)}</text>
  <text x="16" y="440" font-family="Arial, Helvetica, sans-serif" font-size="10" font-weight="700" letter-spacing="1.4" fill="#111">SHIP FROM</text>
  <text font-family="Arial, Helvetica, sans-serif" font-size="11" fill="#111">${tspans(v.fromLines, 16, 456, 13)}</text>
  <line x1="0" y1="568" x2="400" y2="568" stroke="#111" stroke-width="1"/>
  <text x="16" y="586" font-family="ui-monospace, Menlo, monospace" font-size="10" fill="#111">BILLING P/P</text>
  <text x="200" y="586" text-anchor="middle" font-family="ui-monospace, Menlo, monospace" font-size="10" fill="#111">${esc(v.weight)}</text>
  <text x="384" y="586" text-anchor="end" font-family="ui-monospace, Menlo, monospace" font-size="10" fill="#111">UPS</text>
`);
  }

  if (settings.template === "fedex") {
    return wrap(`
  <text x="16" y="42" font-family="Arial, Helvetica, sans-serif" font-size="32" font-weight="700" fill="#111">FedEx</text>
  <text x="16" y="62" font-family="Arial, Helvetica, sans-serif" font-size="12" font-weight="700" letter-spacing="1.2" fill="#111">${esc(v.serviceUpper)}</text>
  <rect x="286" y="16" width="98" height="48" fill="none" stroke="#111" stroke-width="2"/>
  <text x="335" y="36" text-anchor="middle" font-family="ui-monospace, Menlo, monospace" font-size="10" fill="#111">${esc(v.shipDate)}</text>
  <text x="335" y="52" text-anchor="middle" font-family="ui-monospace, Menlo, monospace" font-size="10" fill="#111">${esc(v.weight)}</text>
  <line x1="16" y1="74" x2="384" y2="74" stroke="#111" stroke-width="4"/>
  <text x="16" y="98" font-family="Arial, Helvetica, sans-serif" font-size="10" font-weight="700" letter-spacing="1.4" fill="#111">SHIP TO</text>
  <text font-family="Arial, Helvetica, sans-serif" font-size="16" font-weight="700" fill="#111">${tspans(v.toLines, 16, 120, 18)}</text>
  <text x="16" y="250" font-family="ui-monospace, Menlo, monospace" font-size="13" font-weight="700" fill="#111">TRK# ${esc(v.tracking)}</text>
  <svg x="12" y="262" width="376" height="128" viewBox="0 0 400 128"><path d="${v.barcodeWide}" fill="#111" shape-rendering="crispEdges"/></svg>
  <text x="200" y="408" text-anchor="middle" font-family="ui-monospace, Menlo, monospace" font-size="12" letter-spacing="1" fill="#111">${esc(v.tracking)}</text>
  <text x="16" y="426" font-family="Arial, Helvetica, sans-serif" font-size="10" font-weight="700" letter-spacing="1.4" fill="#111">FROM</text>
  <text font-family="Arial, Helvetica, sans-serif" font-size="11" fill="#111">${tspans(v.fromLines, 16, 444, 13)}</text>
  <line x1="0" y1="568" x2="400" y2="568" stroke="#111" stroke-width="1"/>
  <text x="200" y="586" text-anchor="middle" font-family="ui-monospace, Menlo, monospace" font-size="10" fill="#111">FEDEX · ${esc(v.serviceUpper)}</text>
`);
  }

  if (settings.template === "usps") {
    return wrap(`
  <text x="16" y="28" font-family="Arial, Helvetica, sans-serif" font-size="12" font-weight="700" letter-spacing="2" fill="#111">USPS</text>
  <text x="16" y="54" font-family="Arial, Helvetica, sans-serif" font-size="18" font-weight="700" fill="#111">${esc(v.serviceUpper)}</text>
  <rect x="278" y="12" width="106" height="56" fill="none" stroke="#111" stroke-width="2"/>
  <text x="331" y="32" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="9" font-weight="700" fill="#111">U.S. POSTAGE</text>
  <text x="331" y="46" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="9" font-weight="700" fill="#111">PAID</text>
  <text x="331" y="60" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="8" fill="#111">Commercial</text>
  <line x1="0" y1="78" x2="400" y2="78" stroke="#111" stroke-width="2"/>
  <text x="16" y="100" font-family="Arial, Helvetica, sans-serif" font-size="10" font-weight="700" letter-spacing="1.4" fill="#111">SHIP TO</text>
  <text font-family="Arial, Helvetica, sans-serif" font-size="16" font-weight="700" fill="#111">${tspans(v.toLines, 16, 122, 18)}</text>
  <text x="16" y="248" font-family="Arial, Helvetica, sans-serif" font-size="11" font-weight="700" letter-spacing="1.2" fill="#111">USPS TRACKING #</text>
  <svg x="12" y="258" width="376" height="128" viewBox="0 0 400 128"><path d="${v.barcodeWide}" fill="#111" shape-rendering="crispEdges"/></svg>
  <text x="200" y="404" text-anchor="middle" font-family="ui-monospace, Menlo, monospace" font-size="12" letter-spacing="1" fill="#111">${esc(v.tracking)}</text>
  <text x="16" y="422" font-family="Arial, Helvetica, sans-serif" font-size="10" font-weight="700" letter-spacing="1.4" fill="#111">RETURN TO</text>
  <text font-family="Arial, Helvetica, sans-serif" font-size="11" fill="#111">${tspans(v.fromLines, 16, 440, 13)}</text>
  <line x1="0" y1="568" x2="400" y2="568" stroke="#111" stroke-width="1"/>
  <text x="200" y="586" text-anchor="middle" font-family="ui-monospace, Menlo, monospace" font-size="10" fill="#111">USPS · ${esc(v.weight)}</text>
`);
  }

  if (settings.template === "stock" || settings.template == null) {
    return wrap(`
  <text x="16" y="28" font-family="Arial, Helvetica, sans-serif" font-size="12" font-weight="700" letter-spacing="1.6" fill="#111">${esc(v.carrier)}</text>
  <text x="16" y="54" font-family="Arial, Helvetica, sans-serif" font-size="22" font-weight="700" fill="#111">${esc(v.serviceUpper)}</text>
  <text x="384" y="28" text-anchor="end" font-family="ui-monospace, Menlo, monospace" font-size="11" fill="#111">${esc(v.shipDate)}</text>
  <text x="384" y="44" text-anchor="end" font-family="ui-monospace, Menlo, monospace" font-size="11" fill="#111">${esc(v.weight)}</text>
  <text x="384" y="60" text-anchor="end" font-family="ui-monospace, Menlo, monospace" font-size="11" fill="#111">ZONE ${v.zone}</text>
  <line x1="16" y1="70" x2="384" y2="70" stroke="#111" stroke-width="2"/>
  <text x="16" y="90" font-family="Arial, Helvetica, sans-serif" font-size="10" font-weight="700" letter-spacing="1.4" fill="#111">SHIP TO</text>
  <text font-family="Arial, Helvetica, sans-serif" font-size="16" font-weight="700" fill="#111">${tspans(v.toLines, 16, 112, 18)}</text>
  ${maxiSvg(v.dots, 300, 88, 84)}
  <text x="200" y="250" text-anchor="middle" font-family="ui-monospace, Menlo, monospace" font-size="14" font-weight="700" letter-spacing="1.4" fill="#111">${esc(v.route)}</text>
  <svg x="12" y="258" width="376" height="128" viewBox="0 0 400 128"><path d="${v.barcodeWide}" fill="#111" shape-rendering="crispEdges"/></svg>
  <text x="200" y="404" text-anchor="middle" font-family="ui-monospace, Menlo, monospace" font-size="13" letter-spacing="1.1" fill="#111">${esc(v.tracking)}</text>
  <text x="16" y="422" font-family="Arial, Helvetica, sans-serif" font-size="10" font-weight="700" letter-spacing="1.4" fill="#111">SHIP FROM</text>
  <text font-family="Arial, Helvetica, sans-serif" font-size="11" fill="#111">${tspans(v.fromLines, 16, 440, 13)}</text>
  <line x1="16" y1="568" x2="384" y2="568" stroke="#111" stroke-width="1"/>
  <text x="16" y="586" font-family="ui-monospace, Menlo, monospace" font-size="10" fill="#111">BILLABLE ${v.billableLb} LB · PREPAID · ${esc(v.carrier)}</text>
`);
  }

  if (settings.template === "brand") {
    const logo = settings.showLogo
      ? `<g transform="translate(16,14) scale(1.35)">${LOGO_MARK}</g>`
      : "";
    return wrap(`
  <rect width="400" height="72" fill="#16170f"/>
  ${logo}
  <text x="${settings.showLogo ? 64 : 20}" y="40" font-family="Georgia, 'Times New Roman', serif" font-size="15" fill="#efece4">${esc(COMPANY_NAME)}</text>
  <text x="${settings.showLogo ? 64 : 20}" y="56" font-family="ui-sans-serif, system-ui, Arial, sans-serif" font-size="8" letter-spacing="2" fill="#efece4">UPS · ${esc(COMPANY_SHORT)}</text>
  <text x="20" y="112" font-family="Georgia, 'Times New Roman', serif" font-size="28" font-weight="600" fill="#111">${esc(v.serviceUpper)}</text>
  <text x="380" y="100" text-anchor="end" font-family="ui-monospace, Menlo, monospace" font-size="11" fill="#111">ZONE ${v.zone}</text>
  <text x="380" y="116" text-anchor="end" font-family="ui-monospace, Menlo, monospace" font-size="11" fill="#111">${esc(v.weight)}</text>
  <line x1="20" y1="128" x2="380" y2="128" stroke="#111" stroke-width="2"/>
  <text x="20" y="148" font-family="ui-sans-serif, system-ui, Arial, sans-serif" font-size="9" letter-spacing="1.8" fill="#555">DELIVER TO</text>
  <text font-family="ui-sans-serif, system-ui, Arial, sans-serif" font-size="15" font-weight="600" fill="#111">${tspans(v.toLines, 20, 170, 18)}</text>
  ${settings.showMaxicode ? maxiSvg(v.dots, 292, 140, 88) : ""}
  <text x="200" y="280" text-anchor="middle" font-family="ui-sans-serif, system-ui, Arial, sans-serif" font-size="13" letter-spacing="1.5" fill="#111">${esc(v.route)}</text>
  <svg x="8" y="288" width="384" height="132" viewBox="0 0 400 128"><path d="${v.barcodeWide}" fill="#111" shape-rendering="crispEdges"/></svg>
  <text x="200" y="436" text-anchor="middle" font-family="ui-monospace, Menlo, monospace" font-size="13" letter-spacing="1.2" fill="#111">${esc(v.tracking)}</text>
  ${
    settings.showFrom
      ? `<text x="20" y="456" font-family="ui-sans-serif, system-ui, Arial, sans-serif" font-size="10" fill="#111">From ${esc(v.fromLines.join(" · "))}</text>`
      : ""
  }
  <text x="20" y="578" font-family="ui-sans-serif, system-ui, Arial, sans-serif" font-size="8" fill="#666">${footer}</text>
`);
  }

  if (settings.template === "split") {
    return wrap(`
  <text x="20" y="40" font-family="Georgia, 'Times New Roman', serif" font-size="22" fill="#111">${esc(PRODUCT_NAME)}</text>
  <text x="20" y="56" font-family="ui-sans-serif, system-ui, Arial, sans-serif" font-size="9" letter-spacing="2" fill="#111">${esc(COMPANY_SHORT)} · ${esc(v.serviceUpper)}</text>
  <text x="380" y="40" text-anchor="end" font-family="ui-monospace, Menlo, monospace" font-size="11" fill="#111">ZN ${v.zone}</text>
  <text x="380" y="56" text-anchor="end" font-family="ui-monospace, Menlo, monospace" font-size="11" fill="#111">${esc(v.weight)}</text>
  <line x1="20" y1="70" x2="380" y2="70" stroke="#111" stroke-width="2"/>
  <text x="20" y="92" font-family="ui-sans-serif, system-ui, Arial, sans-serif" font-size="9" letter-spacing="1.8" fill="#555">FROM</text>
  <text font-family="ui-sans-serif, system-ui, Arial, sans-serif" font-size="11" fill="#111">${settings.showFrom ? tspans(v.fromLines, 20, 112, 14) : ""}</text>
  <line x1="200" y1="84" x2="200" y2="250" stroke="#111" stroke-width="1"/>
  <text x="220" y="92" font-family="ui-sans-serif, system-ui, Arial, sans-serif" font-size="9" letter-spacing="1.8" fill="#555">TO</text>
  <text font-family="ui-sans-serif, system-ui, Arial, sans-serif" font-size="14" font-weight="600" fill="#111">${tspans(v.toLines, 220, 112, 16)}</text>
  ${settings.showMaxicode ? maxiSvg(v.dots, 300, 250, 72) : ""}
  <text x="200" y="300" text-anchor="middle" font-family="ui-sans-serif, system-ui, Arial, sans-serif" font-size="13" letter-spacing="1.5" fill="#111">${esc(v.route)}</text>
  <svg x="8" y="312" width="384" height="132" viewBox="0 0 400 128"><path d="${v.barcodeWide}" fill="#111" shape-rendering="crispEdges"/></svg>
  <text x="200" y="460" text-anchor="middle" font-family="ui-monospace, Menlo, monospace" font-size="13" fill="#111">${esc(v.tracking)}</text>
  <text x="200" y="578" text-anchor="middle" font-family="ui-sans-serif, system-ui, Arial, sans-serif" font-size="8" fill="#666">${footer}</text>
`);
  }

  if (settings.template === "bold") {
    return wrap(`
  <text x="20" y="56" font-family="Georgia, 'Times New Roman', serif" font-size="36" font-weight="600" fill="#111">${esc(v.serviceUpper)}</text>
  <text x="20" y="78" font-family="ui-monospace, Menlo, monospace" font-size="11" fill="#111">ZONE ${v.zone} · ${esc(v.shipDate)} · ${esc(v.weight)}</text>
  <text x="20" y="110" font-family="ui-sans-serif, system-ui, Arial, sans-serif" font-size="9" letter-spacing="1.8" fill="#555">SHIP TO</text>
  <text font-family="ui-sans-serif, system-ui, Arial, sans-serif" font-size="16" font-weight="600" fill="#111">${tspans(v.toLines, 20, 132, 20)}</text>
  ${settings.showMaxicode ? maxiSvg(v.dots, 292, 100, 88) : ""}
  <text x="200" y="340" text-anchor="middle" font-family="ui-sans-serif, system-ui, Arial, sans-serif" font-size="13" letter-spacing="1.5" fill="#111">${esc(v.route)}</text>
  <svg x="8" y="350" width="384" height="132" viewBox="0 0 400 128"><path d="${v.barcodeWide}" fill="#111" shape-rendering="crispEdges"/></svg>
  <text x="200" y="498" text-anchor="middle" font-family="ui-monospace, Menlo, monospace" font-size="13" fill="#111">${esc(v.tracking)}</text>
  ${
    settings.showFrom
      ? `<text x="20" y="518" font-family="ui-sans-serif, system-ui, Arial, sans-serif" font-size="10" fill="#111">${esc(v.fromLines.join(" · "))}</text>`
      : ""
  }
  <text x="20" y="578" font-family="ui-sans-serif, system-ui, Arial, sans-serif" font-size="8" fill="#666">${footer}</text>
`);
  }

  return wrap(`
  <rect x="8" y="8" width="384" height="584" fill="none" stroke="#111" stroke-width="1.5"/>
  <text x="20" y="42" font-family="Georgia, 'Times New Roman', serif" font-size="26" font-weight="600" fill="#111">${esc(v.serviceUpper)}</text>
  <text x="20" y="60" font-family="ui-sans-serif, system-ui, Arial, sans-serif" font-size="9" letter-spacing="2.4" fill="#111">UPS · ${esc(COMPANY_SHORT)}</text>
  <text x="380" y="32" text-anchor="end" font-family="ui-monospace, Menlo, monospace" font-size="12" fill="#111">ZONE ${v.zone}</text>
  <text x="380" y="48" text-anchor="end" font-family="ui-monospace, Menlo, monospace" font-size="11" fill="#111">${esc(v.shipDate)}</text>
  <text x="380" y="64" text-anchor="end" font-family="ui-monospace, Menlo, monospace" font-size="11" fill="#111">${esc(v.weight)}</text>
  <line x1="20" y1="74" x2="380" y2="74" stroke="#111" stroke-width="2"/>
  <text x="20" y="94" font-family="ui-sans-serif, system-ui, Arial, sans-serif" font-size="9" letter-spacing="1.8" fill="#555">SHIP TO</text>
  <text font-family="ui-sans-serif, system-ui, Arial, sans-serif" font-size="14" fill="#111">${tspans(v.toLines, 20, 116, 16)}</text>
  ${maxi}
  <line x1="20" y1="230" x2="380" y2="230" stroke="#111" stroke-width="1"/>
  <text x="200" y="252" text-anchor="middle" font-family="ui-sans-serif, system-ui, Arial, sans-serif" font-size="13" letter-spacing="1.5" fill="#111">${esc(v.route)}</text>
  <svg x="8" y="262" width="384" height="132" viewBox="0 0 400 128"><path d="${v.barcodeWide}" fill="#111" shape-rendering="crispEdges"/></svg>
  <text x="200" y="412" text-anchor="middle" font-family="ui-monospace, Menlo, monospace" font-size="13" letter-spacing="1.2" fill="#111">${esc(v.tracking)}</text>
  <line x1="20" y1="428" x2="380" y2="428" stroke="#111" stroke-width="1"/>
  <text x="20" y="446" font-family="ui-sans-serif, system-ui, Arial, sans-serif" font-size="9" letter-spacing="1.8" fill="#555">SHIP FROM</text>
  ${from}
  <text x="20" y="560" font-family="ui-sans-serif, system-ui, Arial, sans-serif" font-size="9" letter-spacing="1.4" fill="#111">BILLABLE ${v.billableLb} LB · PREPAID</text>
  <text x="20" y="578" font-family="ui-sans-serif, system-ui, Arial, sans-serif" font-size="8" fill="#666">${footer}</text>
`);
}
