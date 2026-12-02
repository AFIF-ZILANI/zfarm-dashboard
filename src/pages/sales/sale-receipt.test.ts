// Run with `bun test src/pages/sales`.
import { expect, test } from "bun:test";
import { saleReceiptHtml } from "./sale-receipt";
import type { SaleDetail } from "./types";

const sale = (over: Record<string, unknown> = {}) =>
  ({
    sale_date: "2026-12-01T00:00:00.000Z",
    status: "ACTIVE",
    cancel_reason: null,
    discount_type: null,
    discount_value: null,
    total: "900.00",
    returned_total: "0.00",
    paid: "300.00",
    due: "600.00",
    items: [
      { id: "L1", item: { name: "Feed <b>5kg</b>" }, unit: "BAG", quantity: "5", unit_price: "200.00", discount_type: "PERCENT", discount_value: "10", total_price: "900.00" },
    ],
    returns: [],
    ...over,
  }) as unknown as SaleDetail;
const html = (s: SaleDetail, customer: string | null = "Rahim & Sons") => saleReceiptHtml(s, { customer, quantity: (_l, q) => `${Number(q)} bag` });

test("the receipt names the farm, customer, lines, discount, total, paid and due", () => {
  const out = html(sale());
  for (const text of ["ZeroD Farms", "Rahim &amp; Sons", "5 bag", "10%", "৳900", "৳300", "৳600"]) expect(out).toContain(text);
});

test("names typed by people can't add markup to the page", () => {
  const out = html(sale());
  expect(out).not.toContain("<b>5kg");
  expect(out).toContain("Feed &lt;b&gt;5kg&lt;/b&gt;");
});

test("returns and a cancel are on the receipt only when there are any", () => {
  expect(html(sale())).not.toContain("Returned");
  const returned = html(
    sale({ returned_total: "180.00", returns: [{ id: "r", date: "2026-12-02T00:00:00.000Z", reason: "Damaged", credit: "180.00", refund: "0.00", to_advance: "0.00", cancel: false, items: [{ sale_item_id: "L1", quantity: "1", credit: "180.00" }] }] }),
  );
  expect(returned).toContain("Returned");
  expect(returned).toContain("Damaged");
  expect(html(sale({ status: "CANCELLED", cancel_reason: "Entered twice" }))).toContain("Cancelled");
});

test("a sale with no customer reads Walk-in", () => {
  expect(html(sale(), null)).toContain("Walk-in");
});
