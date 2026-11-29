// Run with `bun test src/pages/payments`.
import { expect, test } from "bun:test";
import { itemsSummary, matchesBill, openBills, purchaseBill } from "./payment-bills";

const purchase = (id: string, invoice_no: string | null, date: string, names: string[]) => ({
  id,
  invoice_no,
  purchase_date: date,
  items: names.map((name) => ({ item: { name } })),
});

test("a purchase with no invoice is told apart by its supplier, date and items", () => {
  const b = purchaseBill(purchase("p1", null, "2026-11-20", ["Starter feed", "Grower feed", "Vit C"]), "Karim Traders", { paid: "500", due: "1500" });
  expect(b).toMatchObject({
    party: "Karim Traders",
    title: "No invoice",
    detail: "Starter feed, Grower feed +1 more",
    total: 2000,
    due: 1500,
    href: "/purchases/p1",
  });
  expect(purchaseBill(purchase("p2", "INV-7", "2026-11-20", []), undefined, { paid: "0", due: "1" })).toMatchObject({
    party: "No supplier named",
    title: "Invoice INV-7",
    detail: "No items",
  });
});

test("search matches every word across supplier, invoice, items and amounts", () => {
  const b = purchaseBill(purchase("p1", null, "2026-11-20", ["Starter feed"]), "Karim Traders", { paid: "0", due: "1500" });
  expect(matchesBill(b, "karim starter")).toBe(true);
  expect(matchesBill(b, "1500")).toBe(true);
  expect(matchesBill(b, "karim grower")).toBe(false);
  expect(matchesBill(b, "  ")).toBe(true);
});

test("open bills: paid ones drop out (unless kept), oldest first", () => {
  const amounts = (due: string) => ({ paid: "0", due });
  const bills = [
    purchaseBill(purchase("new", null, "2026-11-25", []), "B", amounts("10")),
    purchaseBill(purchase("paid", null, "2026-11-01", []), "A", amounts("0")),
    purchaseBill(purchase("old", null, "2026-11-02", []), "A", amounts("10")),
  ];
  expect(openBills(bills).map((b) => b.id)).toEqual(["old", "new"]);
  expect(openBills(bills, "paid").map((b) => b.id)).toEqual(["paid", "old", "new"]);
  expect(itemsSummary(["A", "B"])).toBe("A, B");
});
