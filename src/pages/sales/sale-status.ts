// Relative, not "@/": bun test runs this file and has no path alias.
import { toCents } from "../../lib/utils";
import type { Tone } from "../../components/shared/status-badge";

export type SaleChip = {
  tone: Tone;
  label: "Cancelled" | "Returned" | "Unpaid" | "Part paid" | "Paid" | "Returned part" | "Price pending";
};

type StatusRow = {
  status: "ACTIVE" | "CANCELLED";
  total: string;
  returned_total: string;
  paid: string;
  due: string;
  price_pending?: boolean;
};

/** The chips a sale wears, main one first. Cancelled wins; a sale returned in full reads Returned (it owes
 * nothing, but nobody paid for it, so never Paid); otherwise the money chip, and Returned part beside it when
 * some of it came back. Paid/due are the row's true figures (net of returns), never re-derived here. */
export function saleStatus(row: StatusRow): SaleChip[] {
  if (row.status === "CANCELLED") return [{ tone: "critical", label: "Cancelled" }];
  // What it owes isn't known until it is priced, so no money chip.
  if (row.price_pending) return [{ tone: "warning", label: "Price pending" }];
  const returned = toCents(Number(row.returned_total));
  if (returned > 0 && returned >= toCents(Number(row.total))) return [{ tone: "neutral", label: "Returned" }];
  const money: SaleChip =
    Number(row.due) <= 0
      ? { tone: "success", label: "Paid" }
      : Number(row.paid) > 0
        ? { tone: "warning", label: "Part paid" }
        : // Nothing paid is at least as urgent as part paid, so it never reads calmer than it.
          { tone: "warning", label: "Unpaid" };
  return returned > 0 ? [money, { tone: "info", label: "Returned part" }] : [money];
}

/** The list's status filter; the values are the server's (validators/sale.validator.ts). */
export const SALE_STATUS_FILTERS = [
  { value: "PRICE_PENDING", label: "Price pending" },
  { value: "UNPAID", label: "Unpaid" },
  { value: "PART_PAID", label: "Part paid" },
  { value: "PAID", label: "Paid" },
  { value: "CANCELLED", label: "Cancelled" },
  { value: "WAITING_SCAN", label: "Waiting for scan" },
] as const;
export type SaleStatusFilter = (typeof SALE_STATUS_FILTERS)[number]["value"];
