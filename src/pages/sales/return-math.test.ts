// Run with `bun test src/pages/sales`. The numbers are the server's own (server/src/lib/return-math.test.ts).
import { expect, test } from "bun:test";
import { asksMoneyBack, lineCredit, moneyBackExcess, returnCredit } from "./return-math";

test("a line's net unit price, scaled by the sale's own discount", () => {
  // Line 5 x 100 = 500 on a sale of 500 + 500 with 100 off (total 900): 2 back credits 2 x 100 x 0.9.
  expect(lineCredit({ lineTotal: 500, lineQty: 5, qty: 2, saleTotal: 900, linesSum: 1000 })).toBe(180);
});
test("a sale whose lines sum to nothing credits nothing", () => {
  expect(lineCredit({ lineTotal: 0, lineQty: 1, qty: 1, saleTotal: 0, linesSum: 0 })).toBe(0);
});

const sale = (returned: string[] = ["0", "0"], returned_total = "0") => ({
  total: "900.00",
  returned_total,
  items: [
    { id: "a", quantity: "5", returned_quantity: returned[0]!, total_price: "500.00" },
    { id: "b", quantity: "5", returned_quantity: returned[1]!, total_price: "500.00" },
  ],
});
test("a part return is the sum of its lines' credits", () => {
  expect(returnCredit(sale(), { a: 2 })).toBe(180);
  expect(returnCredit(sale(), { a: 2, b: 1 })).toBe(270);
});
test("the return that empties the sale credits exactly what is left", () => {
  // 3 + 5 back after 2 already credited 180: the rest is 900 - 180, not the rounded sum of its lines.
  expect(returnCredit(sale(["2", "0"], "180.00"), { a: 3, b: 5 })).toBe(720);
});

test("what a credit leaves beyond what the sale still owes is what was paid and goes back", () => {
  expect(moneyBackExcess(180, 100)).toBe(80);
  expect(moneyBackExcess(180, 180)).toBe(0);
  expect(moneyBackExcess(180, 500)).toBe(0);
  // Floats: 0.3 - 0.1 is 0.19999999999999998.
  expect(moneyBackExcess(0.3, 0.1)).toBe(0.2);
});

test("the server asking how the money goes back is told apart from any other refusal", () => {
  expect(asksMoneyBack({ fields: { money_back: "Refund it, or keep it as the customer's advance" } })).toBe(true);
  expect(asksMoneyBack({ fields: { return_date: "Pick the sale's date or a later one" } })).toBe(false);
  expect(asksMoneyBack({})).toBe(false);
});
