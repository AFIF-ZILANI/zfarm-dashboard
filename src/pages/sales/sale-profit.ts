import { toCents } from "../../lib/utils";

/** An unknown cost reads as a dash: "unknown" must never look like "free". */
export const NO_COST = "—";

/** What a sale brought in (after every discount) less what its stock cost; null when any line's cost is unknown.
 * A part-scanned QR sale counts only the bottles scanned so far, so its profit moves as the phone scans. */
export function saleProfit(total: string | number, items: { cost_total: string | null }[]): number | null {
  if (items.some((l) => l.cost_total === null)) return null;
  return toCents(Number(total) - items.reduce((sum, l) => sum + Number(l.cost_total), 0));
}

/** The hint under the Gross profit tile: how many sales it leaves out. */
export const costUnknownHint = (n: number) => (n > 0 ? `${n} ${n === 1 ? "sale" : "sales"} without cost` : undefined);
