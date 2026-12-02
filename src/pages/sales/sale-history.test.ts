// Run with `bun test src/pages/sales`.
import { expect, test } from "bun:test";
import { saleHistory } from "./sale-history";
import type { SaleDetail } from "./types";

const line = { id: "L1", item: { name: "Feed" }, unit: "BAG", quantity: "5" };
const base = {
  sale_date: "2026-12-01T00:00:00.000Z",
  total: "900.00",
  paid_amount: "0.00",
  items: [line],
  bottles: [],
  payments: [],
  returns: [],
};
const sale = (over: Record<string, unknown>) => ({ ...base, ...over }) as unknown as SaleDetail;
const qty = (_l: unknown, q: string) => `${Number(q)} bag`;
const titles = (s: SaleDetail) => saleHistory(s, { quantity: qty }).map((e) => e.title);

test("a sale's life reads oldest first: recorded, paid, scanned, returned, money given back", () => {
  const s = sale({
    payments: [
      { id: "p2", date: "2026-12-05T00:00:00.000Z", amount: "180.00", direction: "OUTGOING", account: "Cash", transaction_ref: null, note: null },
      { id: "p1", date: "2026-12-01T00:00:00.000Z", amount: "900.00", direction: "INCOMING", account: "Cash", transaction_ref: "TX1", note: null },
    ],
    returns: [
      { id: "r1", date: "2026-12-05T00:00:00.000Z", reason: "Came back", credit: "180.00", refund: "180.00", to_advance: "0.00", cancel: false, items: [{ sale_item_id: "L1", quantity: "1", credit: "180.00" }] },
    ],
    // Scanned later the same day as the return: still before it (a scan is rank 2, a return 3).
    bottles: [{ id: "b1", line_id: "L1", size: "1", unit: "LITER", lot_date: "2026-11-01", sold_by: "Rahim", sold_at: "2026-12-05T08:00:00.000Z" }],
  });
  expect(titles(s)).toEqual(["Sale recorded", "Payment received", "Pack scanned", "Items returned", "Money given back"]);
  const events = saleHistory(s, { quantity: qty });
  expect(events[1]!.detail).toBe("Cash · ref TX1");
  expect(events[1]!.amount).toBe("৳900");
  expect(events[2]!.detail).toBe("Feed · by Rahim");
  expect(events[3]!.detail).toBe("Came back · 1 bag Feed · ৳180 refunded");
  expect(events[4]!.amount).toBe("−৳180");
});

test("packs scanned by one person on one day are one row", () => {
  const b = (id: string, by: string, at: string) => ({ id, line_id: "L1", size: "1", unit: "LITER", lot_date: "2026-11-01", sold_by: by, sold_at: at });
  const s = sale({
    bottles: [b("1", "Rahim", "2026-12-03T04:00:00.000Z"), b("2", "Rahim", "2026-12-03T04:05:00.000Z"), b("3", "Karim", "2026-12-03T05:00:00.000Z")],
  });
  expect(titles(s)).toEqual(["Sale recorded", "2 packs scanned", "Pack scanned"]);
});

test("money saved with the sale (no payment row behind it) still shows", () => {
  expect(titles(sale({ paid_amount: "300.00" }))).toEqual(["Sale recorded", "Paid when recorded"]);
});

test("a cancel reads as the cancel, not as one more return", () => {
  const s = sale({
    returns: [{ id: "r1", date: "2026-12-02T00:00:00.000Z", reason: "Entered twice", credit: "900.00", refund: "0.00", to_advance: "0.00", cancel: true, items: [{ sale_item_id: "L1", quantity: "5", credit: "900.00" }] }],
  });
  const events = saleHistory(s, { quantity: qty });
  expect(events.map((e) => e.title)).toEqual(["Sale recorded", "Sale cancelled"]);
  expect(events[1]!.detail).toBe("Entered twice · 5 bag Feed");
});

test("a return kept as advance shows once, as the return: no money-given-back row", () => {
  const s = sale({
    payments: [
      { id: "p1", date: "2026-12-01T00:00:00.000Z", amount: "900.00", direction: "INCOMING", account: "Cash", transaction_ref: null, note: null, kept_as_advance: false },
      { id: "p2", date: "2026-12-05T00:00:00.000Z", amount: "180.00", direction: "OUTGOING", account: "Cash", transaction_ref: null, note: null, kept_as_advance: true },
    ],
    returns: [
      { id: "r1", date: "2026-12-05T00:00:00.000Z", reason: "Came back", credit: "180.00", refund: "0.00", to_advance: "180.00", cancel: false, items: [{ sale_item_id: "L1", quantity: "1", credit: "180.00" }] },
    ],
  });
  const events = saleHistory(s, { quantity: qty });
  expect(events.map((e) => e.title)).toEqual(["Sale recorded", "Payment received", "Items returned"]);
  expect(events[2]!.detail).toBe("Came back · 1 bag Feed · ৳180 kept as advance");
});
