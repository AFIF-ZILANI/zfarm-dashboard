// Run with `bun test src/pages/sales`.
import { expect, test } from "bun:test";
import { costUnknownHint, saleProfit } from "./sale-profit";

test("profit is the sale total less the cost of every line", () => {
  expect(saleProfit("1000.00", [{ cost_total: "400.50" }, { cost_total: "0.00" }])).toBe(599.5);
  expect(saleProfit("100.00", [{ cost_total: "130.00" }])).toBe(-30);
});
test("one unknown cost makes the whole profit unknown, never a number", () => {
  expect(saleProfit("1000.00", [{ cost_total: "400.00" }, { cost_total: null }])).toBeNull();
});
test("a farm-made sale (cost 0.00 on every line) is all profit", () => {
  expect(saleProfit("250.00", [{ cost_total: "0.00" }])).toBe(250);
});
test("the Gross profit hint names how many sales are left out", () => {
  expect(costUnknownHint(0)).toBeUndefined();
  expect(costUnknownHint(1)).toBe("1 sale without cost");
  expect(costUnknownHint(3)).toBe("3 sales without cost");
});
