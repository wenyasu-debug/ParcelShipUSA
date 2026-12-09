import { readFileSync } from "node:fs";
import { chromium } from "playwright";

const input = process.argv[2] ?? "docs/WAYBILL-DEVELOPER-HANDOVER.md";
const output =
  process.argv[3] ??
  input.replace(/\.md$/i, "").replace(/WAYBILL-DEVELOPER-HANDOVER$/, "Waybill-Developer-Handover") + ".pdf";
const title = input.includes("SRS") ? "Waybill — Software Requirements Specification" : "Waybill — Developer Handover";
const foot = input.includes("SRS")
  ? "Enhanced Logistics Service · Waybill SRS · version 1.0 · 4 November 2026. Repository wins if this document and the code disagree. UPS secrets are not in this file."
  : "Enhanced Logistics Service · Waybill developer handover · version 1.0 · 21 October 2026. Repository wins if this document and the code disagree. UPS secrets are not in this file.";
const md = readFileSync(input, "utf8");

function inline(s) {
  return s
    .replace(/&/g, "&")
    .replace(/</g, "<")
    .replace(/>/g, ">")
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
}

function toHtml(src) {
  const lines = src.replace(/\r\n/g, "\n").split("\n");
  let html = "";
  let i = 0;
  const flushPara = (buf) => {
    if (!buf.length) return;
    html += `<p>${inline(buf.join(" "))}</p>\n`;
  };
  while (i < lines.length) {
    const line = lines[i];
    if (line.startsWith("```")) {
      const buf = [];
      i += 1;
      while (i < lines.length && !lines[i].startsWith("```")) {
        buf.push(lines[i]);
        i += 1;
      }
      html += `<pre><code>${buf.join("\n").replace(/&/g, "&").replace(/</g, "<")}</code></pre>\n`;
      i += 1;
      continue;
    }
    if (line.startsWith("|")) {
      const rows = [];
      while (i < lines.length && lines[i].startsWith("|")) {
        rows.push(lines[i]);
        i += 1;
      }
      const cells = (row) =>
        row
          .split("|")
          .slice(1, -1)
          .map((c) => c.trim());
      const head = cells(rows[0]);
      const body = rows.slice(2).map(cells);
      html += "<table><thead><tr>";
      for (const c of head) html += `<th>${inline(c)}</th>`;
      html += "</tr></thead><tbody>";
      for (const r of body) {
        html += "<tr>";
        for (const c of r) html += `<td>${inline(c)}</td>`;
        html += "</tr>";
      }
      html += "</tbody></table>\n";
      continue;
    }
    const heading = /^(#{1,6}) (.+)$/.exec(line);
    if (heading) {
      const level = Math.min(heading[1].length, 4);
      html += `<h${level}>${inline(heading[2])}</h${level}>\n`;
      i += 1;
      continue;
    }
    if (line.startsWith("> ")) {
      const buf = [];
      while (i < lines.length && lines[i].startsWith("> ")) {
        buf.push(lines[i].slice(2));
        i += 1;
      }
      html += `<blockquote>${inline(buf.join(" "))}</blockquote>\n`;
      continue;
    }
    if (line.startsWith("- [ ] ") || line.startsWith("- ")) {
      const ordered = false;
      html += "<ul>";
      while (i < lines.length && (lines[i].startsWith("- ") || lines[i].startsWith("- [ ] "))) {
        const item = lines[i].startsWith("- [ ] ") ? lines[i].slice(6) : lines[i].slice(2);
        const mark = lines[i].startsWith("- [ ] ") ? "☐ " : "";
        html += `<li>${mark}${inline(item)}</li>`;
        i += 1;
      }
      html += "</ul>\n";
      void ordered;
      continue;
    }
    if (line.trim() === "---") {
      html += "<hr/>\n";
      i += 1;
      continue;
    }
    if (line.trim() === "") {
      i += 1;
      continue;
    }
    const buf = [];
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !lines[i].startsWith("#") &&
      !lines[i].startsWith("|") &&
      !lines[i].startsWith("```") &&
      !lines[i].startsWith("- ") &&
      !lines[i].startsWith("> ") &&
      lines[i].trim() !== "---"
    ) {
      buf.push(lines[i].trim());
      i += 1;
    }
    flushPara(buf);
  }
  return html;
}

const body = toHtml(md);
const page = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<title>${title}</title>
<style>
  @page { size: Letter; margin: 0.7in 0.75in; }
  body { font: 10.5pt/1.45 "Iowan Old Style", Palatino, "Palatino Linotype", Georgia, serif; color: #1c1917; }
  h1 { font: 22pt/1.15 Georgia, serif; margin: 0 0 8px; letter-spacing: -0.02em; }
  h2 { font: 13.5pt/1.2 Georgia, serif; margin: 22px 0 6px; padding-top: 8px; border-top: 1px solid #d6d3d1; page-break-after: avoid; }
  h3 { font: 11.5pt/1.2 Georgia, serif; margin: 14px 0 4px; page-break-after: avoid; }
  h4 { font: 10.5pt/1.25 Georgia, serif; margin: 12px 0 4px; page-break-after: avoid; color: #1e3a5f; }
  p { margin: 0 0 8px; }
  blockquote { margin: 8px 0 12px; padding: 8px 12px; border-left: 3px solid #1e3a5f; background: #f4f1ea; font-style: italic; }
  code { font-family: ui-monospace, "SF Mono", Menlo, Consolas, monospace; font-size: 9pt; background: #f5f5f4; padding: 0 3px; }
  pre { background: #1c1917; color: #fafaf9; padding: 10px 12px; border-radius: 4px; font-size: 8.5pt; line-height: 1.4; white-space: pre-wrap; page-break-inside: avoid; }
  pre code { background: transparent; color: inherit; padding: 0; }
  table { width: 100%; border-collapse: collapse; margin: 6px 0 12px; font-size: 9.5pt; page-break-inside: avoid; }
  th, td { border: 1px solid #d6d3d1; padding: 4px 6px; text-align: left; vertical-align: top; }
  th { background: #1e3a5f; color: white; font-weight: 600; }
  tr:nth-child(even) td { background: #fafaf9; }
  ul { margin: 4px 0 10px; padding-left: 18px; }
  li { margin: 2px 0; }
  hr { border: 0; border-top: 1px solid #e7e5e4; margin: 14px 0; }
  .foot { margin-top: 18px; font-size: 8.5pt; color: #78716c; }
</style>
</head>
<body>
${body}
<p class="foot">${foot}</p>
</body>
</html>`;

const browser = await chromium.launch({ headless: true });
const tab = await browser.newPage();
await tab.setContent(page, { waitUntil: "load" });
await tab.pdf({
  path: output,
  format: "Letter",
  printBackground: true,
  margin: { top: "0.6in", bottom: "0.6in", left: "0.65in", right: "0.65in" },
});
await browser.close();
console.log("wrote " + output);
