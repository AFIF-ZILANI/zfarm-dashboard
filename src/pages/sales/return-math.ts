// Relative, not "@/": bun test runs this file and has no path alias.
import { toCents } from "../../lib/utils";

/** What `qty` of a sale line coming back is worth: the line's net unit price, scaled by the sale's own discount
 * (sale total / sum of line totals), to 2 places. Same formula as the server's lib/return-math.ts.
 * ponytail: floats, so a half-cent edge can differ from the server's Decimal by a cent -- it is only a preview;
 * the server's figure is the one saved. */
export function lineCredit(p: { lineTotal: number; lineQty: number; qty: number; saleTotal: number; linesSum: number }): number {
  if (p.linesSum === 0) return 0;
  return toCents(((p.qty * p.lineTotal) / p.lineQty) * (p.saleTotal / p.linesSum));
}

type ReturnableSale = {
  total: string;
  returned_total: string;
  items: { id: string; quantity: string; returned_quantity: string; total_price: string }[];
};

/** What a return of `back` (line id -> quantity, in the line's own unit) credits the sale. The return that
 * empties every line credits what is left of the total instead, so rounding never adds up to more than it. */
export function returnCredit(sale: ReturnableSale, back: Record<string, number>): number {
  const emptied = sale.items.every(
    (l) => Math.abs(Number(l.returned_quantity) + (back[l.id] ?? 0) - Number(l.quantity)) < 0.0005,
  );
  if (emptied) return toCents(Number(sale.total) - Number(sale.returned_total));
  const linesSum = sale.items.reduce((s, l) => s + Number(l.total_price), 0);
  return toCents(
    sale.items.reduce(
      (s, l) =>
        s +
        ((back[l.id] ?? 0) > 0
          ? lineCredit({
              lineTotal: Number(l.total_price),
              lineQty: Number(l.quantity),
              qty: back[l.id]!,
              saleTotal: Number(sale.total),
              linesSum,
            })
          : 0),
      0,
    ),
  );
}

/** What is still out on a line: sold less what already came back (numeric(10,3) on the server). */
export const leftToReturn = (l: { quantity: string; returned_quantity: string }) =>
  Math.round((Number(l.quantity) - Number(l.returned_quantity)) * 1000) / 1000;

export type MoneyBackChoice = { how: "REFUND" | "ADVANCE"; account: string };
export const NO_CHOICE: MoneyBackChoice = { how: "REFUND", account: "" };

/** What the API takes as money_back. Only sent when the credit is more than the sale still owes. */
export const moneyBackBody = (c: MoneyBackChoice) =>
  c.how === "ADVANCE" ? { how: "ADVANCE" as const } : { how: "REFUND" as const, instrument_id: c.account };

/** A refund needs the account the money goes back from; keeping it as advance needs nothing more. */
export const moneyBackReady = (c: MoneyBackChoice) => c.how === "ADVANCE" || c.account !== "";

/** What a credit leaves beyond what the sale still owes: that part was paid, so it goes back to the customer. */
export const moneyBackExcess = (credit: number, due: number) => Math.max(0, toCents(credit - due));

/** True when the server refused a return or cancel because it needed to know how the money goes back. The
 * dialogs hide that question when their own preview says nothing was paid; this brings it back. */
export const asksMoneyBack = (error: { fields?: Record<string, string> }) => error.fields?.money_back !== undefined;
