// Run with `bun test src/pages/sales`.
import { expect, test } from "bun:test";
import { costUnknownHint, saleProfit } from "./sale-profit";

const line = (cost_total: string | null, quantity = "1", scanned?: number) => ({ cost_total, quantity, scanned });
const stock = (total: string) => ({ kind: "STOCK" as const, total });
const coded = (total: string) => ({ kind: "CODED" as const, total });

test("profit is the sale total less the cost of every line", () => {
  expect(saleProfit(stock("1000.00"), [line("400.50"), line("0.00")]).profit).toBe(599.5);
  expect(saleProfit(stock("100.00"), [line("130.00")]).profit).toBe(-30);
});
test("one unknown cost makes the whole profit unknown, never a number", () => {
  expect(saleProfit(stock("1000.00"), [line("400.00"), line(null)])).toEqual({
    profit: null,
    hint: "Cost not known for every line",
  });
});
test("a farm-made sale (cost 0.00 on every line) is all profit", () => {
  expect(saleProfit({ kind: "FARM_MADE", total: "250.00" }, [line("0.00")]).profit).toBe(250);
});
test("a QR sale with bottles still to scan has only part of its cost: no profit yet", () => {
  expect(saleProfit(coded("1000.00"), [line("300.00", "4", 3)])).toEqual({
    profit: null,
    hint: "Waiting for bottle scans",
  });
  expect(saleProfit(coded("1000.00"), [line("0.00", "2", 0)]).hint).toBe("Waiting for bottle scans");
  // one line done, the other not: still waiting
  expect(saleProfit(coded("1000.00"), [line("300.00", "4", 4), line("0.00", "2", 1)]).profit).toBeNull();
});
test("a fully scanned QR sale shows its profit", () => {
  expect(saleProfit(coded("1000.00"), [line("400.00", "4", 4), line("100.00", "2", 2)]).profit).toBe(500);
});
test("the Gross profit hint names how many sales are left out", () => {
  expect(costUnknownHint(0)).toBeUndefined();
  expect(costUnknownHint(1)).toBe("1 sale without cost");
  expect(costUnknownHint(3)).toBe("3 sales without cost");
});
