// Relative, not "@/": bun test runs this file and has no path alias.
import { FARM } from "../../lib/farm-info";
import { printSheet } from "../../lib/print";
import { formatDate, formatTk } from "../../lib/utils";
import type { SaleDetail } from "./types";

type Line = SaleDetail["items"][number];
type Opts = {
  /** Who it was sold to; the sale only carries an id */
  customer: string | null;
  /** A line's quantity in words, as the sale page writes it ("2.5 kg") */
  quantity: (line: Line, quantity: string) => string;
};

const esc = (v: string) => v.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const off = (type: string | null, value: string | null) => (type === null ? "" : type === "PERCENT" ? `${Number(value)}%` : formatTk(value ?? 0));

// Inline styles: it prints on white paper whatever theme the app is in, and a stylesheet would not follow it there.
const CELL = "padding:4px 6px;border-bottom:1px solid #ccc;";
const num = `${CELL}text-align:right;`;
const row = (cells: string[], style = "") =>
  `<tr>${cells.map((c, i) => `<td style="${i === 0 ? CELL : num}${style}">${c}</td>`).join("")}</tr>`;

/** The receipt a customer is handed, as HTML: farm, date, customer, lines with their discounts, totals, returns. */
export function saleReceiptHtml(sale: SaleDetail, opts: Opts): string {
  const lines = sale.items.map((l) =>
    row([esc(l.item.name), esc(opts.quantity(l, l.quantity)), formatTk(l.unit_price), esc(off(l.discount_type, l.discount_value)), formatTk(l.total_price)]),
  );
  const overall = sale.discount_type
    ? row([`Discount on the whole sale (${esc(off(sale.discount_type, sale.discount_value))})`, "", "", "", `−${formatTk(sale.items.reduce((s, l) => s + Number(l.total_price), 0) - Number(sale.total))}`], "font-style:italic;")
    : "";
  const returned = Number(sale.returned_total) > 0;
  const totals = [
    ["Total", formatTk(sale.total)],
    ...(returned ? [["Returned", `−${formatTk(sale.returned_total)}`]] : []),
    ["Paid", formatTk(sale.paid)],
    ["Due", formatTk(sale.due)],
  ];
  const returns = sale.returns.map((r) => {
    const back = r.items.map((it) => {
      const line = sale.items.find((l) => l.id === it.sale_item_id);
      return line ? `${opts.quantity(line, it.quantity)} ${line.item.name}` : "";
    });
    return `<li>${esc(formatDate(r.date))}: ${esc(back.filter(Boolean).join(", "))} (${esc(r.reason)}), credited ${formatTk(r.credit)}${
      Number(r.refund) > 0 ? `, ${formatTk(r.refund)} refunded` : Number(r.to_advance) > 0 ? `, ${formatTk(r.to_advance)} kept as advance` : ""
    }</li>`;
  });
  return `
    <div style="display:flex;justify-content:space-between;gap:24px;border-bottom:2px solid #000;padding-bottom:8px">
      <div><strong style="font-size:18px">${esc(FARM.name)}</strong><br>${esc(FARM.address)}<br>${esc(FARM.contact)}</div>
      <div style="text-align:right"><strong>Sale receipt</strong><br>${esc(formatDate(sale.sale_date))}</div>
    </div>
    <p style="margin:12px 0"><strong>Customer:</strong> ${esc(opts.customer ?? "Walk-in")}</p>
    ${sale.status === "CANCELLED" ? `<p style="margin:12px 0;font-weight:bold">Cancelled${sale.cancel_reason ? `: ${esc(sale.cancel_reason)}` : ""}</p>` : ""}
    <table style="width:100%;border-collapse:collapse;font-size:13px">
      <thead><tr>${["Item", "Quantity", "Price", "Discount", "Total"].map((h, i) => `<th style="${i === 0 ? CELL : num}border-bottom:2px solid #000">${h}</th>`).join("")}</tr></thead>
      <tbody>${lines.join("")}${overall}</tbody>
    </table>
    <table style="margin:12px 0 0 auto;border-collapse:collapse;min-width:220px">
      ${totals.map(([label, value], i) => row([label!, value!], i === 0 || label === "Due" ? "font-weight:bold;" : "")).join("")}
    </table>
    ${returns.length ? `<p style="margin:16px 0 4px"><strong>Returns</strong></p><ul style="margin:0;padding-left:18px">${returns.join("")}</ul>` : ""}
  `;
}

/** Prints the receipt on its own, through the same path as payslips and statements (lib/print.ts). */
export function printSaleReceipt(sale: SaleDetail, opts: Opts) {
  const sheet = document.createElement("div");
  sheet.id = "printable-receipt";
  // Never on screen: it only exists to be printed, and print.ts moves it to the top of <body> for that.
  sheet.className = "hidden print:block";
  sheet.style.cssText = "color:#000;background:#fff;font:14px/1.5 system-ui,sans-serif";
  sheet.innerHTML = saleReceiptHtml(sale, opts);
  document.body.appendChild(sheet);
  printSheet(sheet, () => sheet.remove());
}
