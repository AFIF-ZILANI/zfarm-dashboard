// Relative, not "@/": bun test runs this file and has no path alias.
import { formatDate } from "../../lib/utils";

/** One bill that can be paid, the way the Record payment page lists it: who, which one, and what's left. */
export type Bill = {
  id: string;
  /** Who it's with: the supplier, the buyer, or the expense's category. */
  party: string;
  /** Which one: "Invoice INV-22", "No invoice", a batch code, an expense's remarks. */
  title: string;
  date: string;
  /** What was on it, to tell two bills from the same party apart. */
  detail: string;
  total: number;
  paid: number;
  due: number;
  /** The bill's own page, if it has one. */
  href?: string;
};

type Amounts = { paid: string; due: string };

const bill = (b: Omit<Bill, "total" | "paid" | "due">, amounts: Amounts): Bill => {
  const paid = parseFloat(amounts.paid);
  const due = parseFloat(amounts.due);
  return { ...b, total: paid + due, paid, due };
};

/** "Starter feed, Grower feed +2 more" */
export function itemsSummary(names: string[]): string {
  if (names.length === 0) return "No items";
  return names.length <= 2 ? names.join(", ") : `${names.slice(0, 2).join(", ")} +${names.length - 2} more`;
}

export function purchaseBill(
  p: { id: string; invoice_no: string | null; purchase_date: string; items: { item: { name: string } }[] },
  supplier: string | undefined,
  amounts: Amounts,
): Bill {
  return bill(
    {
      id: p.id,
      party: supplier ?? "No supplier named",
      title: p.invoice_no ? `Invoice ${p.invoice_no}` : "No invoice",
      date: p.purchase_date,
      detail: itemsSummary(p.items.map((l) => l.item.name)),
      href: `/purchases/${p.id}`,
    },
    amounts,
  );
}

export function saleBill(
  s: { id: string; sale_date: string; items: { item: { name: string } }[] },
  customer: string | undefined,
  kindLabel: string,
  amounts: Amounts,
): Bill {
  return bill(
    {
      id: s.id,
      party: customer ?? "Walk-in buyer",
      title: kindLabel,
      date: s.sale_date,
      detail: itemsSummary(s.items.map((l) => l.item.name)),
      href: `/sales/${s.id}`,
    },
    amounts,
  );
}

export function birdSaleBill(
  s: { id: string; sale_date: string; birds_count: number; net_weight: string },
  customer: string | undefined,
  batchCode: string | undefined,
  amounts: Amounts,
): Bill {
  return bill(
    {
      id: s.id,
      party: customer ?? "Walk-in buyer",
      title: batchCode ?? "Bird sale",
      date: s.sale_date,
      detail: `${s.birds_count.toLocaleString()} birds · ${parseFloat(s.net_weight).toLocaleString()} kg`,
      href: `/sales/birds/${s.id}`,
    },
    amounts,
  );
}

export function expenseBill(
  e: { id: string; date: string; remarks: string | null; amount: string },
  category: string,
  batchCode: string | undefined,
  amounts: Amounts,
): Bill {
  return bill(
    { id: e.id, party: category, title: e.remarks || "No remarks", date: e.date, detail: batchCode ?? "Farm-wide" },
    amounts,
  );
}

/** Every word typed has to appear somewhere: the party, the invoice, the items, the date or an amount. */
export function matchesBill(b: Bill, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const hay = [b.party, b.title, b.detail, formatDate(b.date), String(b.due), String(b.total)].join(" ").toLowerCase();
  return words.every((w) => hay.includes(w));
}

/** Open bills, oldest first: the order they're usually settled in. `keep` stays even when fully paid. */
export function openBills(bills: Bill[], keep?: string): Bill[] {
  return bills
    .filter((b) => b.due > 0.005 || b.id === keep)
    .sort((a, b) => a.date.localeCompare(b.date) || a.party.localeCompare(b.party));
}
