// Relative, not "@/": bun test runs this file and has no path alias.
import { farmDayNumber } from "../../lib/farm-day";
import { formatTk } from "../../lib/utils";
import type { SaleDetail } from "./types";

export type HistoryEvent = {
  key: string;
  /** A stored date (day only) or an instant (the time matters: scans) */
  when: string;
  timed: boolean;
  title: string;
  detail: string | null;
  /** Shown as is: "−" in front when money left or came off the sale */
  amount: string | null;
};

type Line = SaleDetail["items"][number];

/** What happened to a sale, oldest first, read off the detail payload alone. Within a farm day the order is the
 * order things naturally happen in: recorded, money in, scans, returns, money given back. */
export function saleHistory(sale: SaleDetail, opts: { quantity: (line: Line, quantity: string) => string }): HistoryEvent[] {
  const lineOf = new Map(sale.items.map((l) => [l.id, l]));
  const events: (HistoryEvent & { rank: number })[] = [
    { key: "sale", when: sale.sale_date, timed: false, rank: 0, title: "Sale recorded", detail: null, amount: formatTk(sale.total) },
  ];
  // Older sales kept what was paid on the row itself, with no payment behind it.
  if (Number(sale.paid_amount) > 0)
    events.push({ key: "saved-paid", when: sale.sale_date, timed: false, rank: 1, title: "Paid when recorded", detail: null, amount: formatTk(sale.paid_amount) });

  for (const p of sale.payments) {
    // Its return line already says "kept as advance"; showing the give-back too would say money left.
    if (p.kept_as_advance) continue;
    const out = p.direction === "OUTGOING";
    events.push({
      key: p.id,
      when: p.date,
      timed: false,
      rank: out ? 4 : 1,
      title: out ? "Money given back" : "Payment received",
      detail: [p.account, p.transaction_ref && `ref ${p.transaction_ref}`, p.note].filter(Boolean).join(" · ") || null,
      amount: `${out ? "−" : ""}${formatTk(p.amount)}`,
    });
  }

  // A manager scanning a sale's packs makes a long run of rows: one per person per farm day.
  const scans = new Map<string, typeof sale.bottles>();
  for (const b of sale.bottles) {
    const key = `${farmDayNumber(new Date(b.sold_at))}|${b.sold_by ?? ""}`;
    scans.set(key, [...(scans.get(key) ?? []), b]);
  }
  for (const [key, packs] of scans) {
    const names = [...new Set(packs.map((b) => lineOf.get(b.line_id)?.item.name).filter(Boolean))].join(", ");
    const by = packs[0]!.sold_by;
    events.push({
      key: `scan:${key}`,
      when: packs[packs.length - 1]!.sold_at,
      timed: true,
      rank: 2,
      title: packs.length === 1 ? "Pack scanned" : `${packs.length} packs scanned`,
      detail: [names, by && `by ${by}`].filter(Boolean).join(" · ") || null,
      amount: null,
    });
  }

  for (const r of sale.returns) {
    const back = r.items
      .map((it) => {
        const line = lineOf.get(it.sale_item_id);
        return line ? `${opts.quantity(line, it.quantity)} ${line.item.name}` : null;
      })
      .filter(Boolean)
      .join(", ");
    const money = Number(r.refund) > 0 ? `${formatTk(r.refund)} refunded` : Number(r.to_advance) > 0 ? `${formatTk(r.to_advance)} kept as advance` : null;
    events.push({
      key: r.id,
      when: r.date,
      timed: false,
      rank: 3,
      title: r.cancel ? "Sale cancelled" : "Items returned",
      detail: [r.reason, back, money].filter(Boolean).join(" · "),
      amount: `−${formatTk(r.credit)}`,
    });
  }

  const day = (e: HistoryEvent) => farmDayNumber(new Date(e.when));
  return events.sort((a, b) => day(a) - day(b) || a.rank - b.rank || Date.parse(a.when) - Date.parse(b.when));
}
