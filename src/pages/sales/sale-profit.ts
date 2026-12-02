import { toCents } from "../../lib/utils";
import type { SaleKind } from "./types";

/** An unknown cost reads as a dash: "unknown" must never look like "free". */
export const NO_COST = "—";

type Line = { cost_total: string | null; quantity: string; scanned?: number };

/** What a sale brought in (after every discount) less what its stock cost, with the hint to show under it.
 * No profit (null) while any line's cost is unknown, or while a QR sale still has bottles to scan: its cost
 * only grows as each bottle is scanned, so a part-scanned sale would read as more profit than it has. */
export function saleProfit(
  sale: { kind: SaleKind; total: string | number },
  items: Line[],
): { profit: number | null; hint: string } {
  if (sale.kind === "CODED" && items.some((l) => (l.scanned ?? 0) < Number(l.quantity)))
    return { profit: null, hint: "Waiting for bottle scans" };
  if (items.some((l) => l.cost_total === null)) return { profit: null, hint: "Cost not known for every line" };
  return {
    profit: toCents(Number(sale.total) - items.reduce((sum, l) => sum + Number(l.cost_total), 0)),
    hint: "Total less the cost of the stock",
  };
}

/** The hint under the Gross profit tile: how many sales it leaves out. */
export const costUnknownHint = (n: number) => (n > 0 ? `${n} ${n === 1 ? "sale" : "sales"} without cost` : undefined);
