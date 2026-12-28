import JsBarcode from "jsbarcode";
import { isEan13 } from "./barcode";

const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function barcodeSvg(code) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  JsBarcode(svg, code, { format: isEan13(code) ? "EAN13" : "CODE128", width: 2, height: 50, fontSize: 16, margin: 10 });
  // من غير viewBox الباركود بيتقص لما الملصق يصغّره
  svg.setAttribute("viewBox", `0 0 ${parseFloat(svg.getAttribute("width"))} ${parseFloat(svg.getAttribute("height"))}`);
  svg.removeAttribute("width");
  svg.removeAttribute("height");
  return new XMLSerializer().serializeToString(svg);
}

const PAPER = {
  label: "@page { size: 50mm 25mm; margin: 0; } .label { break-after: page; } .label:last-child { break-after: auto; }",
  a4: "@page { size: A4; margin: 10mm; } body { display: flex; flex-wrap: wrap; gap: 3mm; align-content: flex-start; } .label { outline: 1px dashed #bbb; break-inside: avoid; }",
};

export function labelsHtml(product, copies, paper) {
  const label = `<div class="label"><div class="name">${escapeHtml(product.name)}</div>${barcodeSvg(product.barcode)}<div class="price">${escapeHtml(product.sellingPrice)} ج</div></div>`;
  return `<!DOCTYPE html><html dir="rtl"><head><meta charset="utf-8"><title>Zouma Barcode</title><style>
    * { box-sizing: border-box; } body { margin: 0; font-family: Arial, sans-serif; color: #000; background: #fff; }
    .label { width: 50mm; height: 25mm; padding: 1mm 2mm; display: flex; flex-direction: column; align-items: center; overflow: hidden; text-align: center; }
    .name { font-size: 8pt; font-weight: bold; line-height: 1.2; max-width: 100%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .label svg { flex: 1; min-height: 0; max-width: 100%; } .price { font-size: 9pt; font-weight: bold; line-height: 1.1; }
    ${PAPER[paper]}</style></head><body onload="window.print();window.close()">${label.repeat(copies)}</body></html>`;
}

export function printLabels(product, copies, paper) {
  const html = labelsHtml(product, copies, paper);
  const printWindow = window.open("", "_blank");
  if (!printWindow) throw new Error("المتصفح منع نافذة الطباعة. اسمح بالنوافذ المنبثقة للموقع وجرّب تاني.");
  printWindow.document.write(html);
  printWindow.document.close();
}
