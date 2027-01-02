// Run with `bun test src/pages/finance`.
import { expect, test } from "bun:test";
import { costPerPlaced, saleForecast } from "./batch-statement";
import type { BatchStatement } from "./types";

const statement = (live: number, revenue: number, day = 50) =>
  ({
    birds: { placed: 1000, died: 0, sold: 1000 - live, live, mortality_rate: 0 },
    revenue: { net: revenue },
    costs: 150_000,
    other_sales_cost: 10_000,
    shared_costs: { total: 40_000, by_category: [] },
    cost_lines: [
      { section: "FEED", label: "A", amount: 90_000 },
      { section: "FEED", label: "B", amount: 10_000 },
      { section: "CHICKS", label: "Chicks", amount: 50_000 },
    ],
    snapshot: { current: null, weighings: [{ day: 1, avg_weight_g: 30 }, { day, avg_weight_g: 1000 }] },
  }) as unknown as BatchStatement;

test("break-even spreads what isn't earned back over the kg left", () => {
  // 200,000 spent, 50,000 earned: 150,000 to find from 500 kg
  expect(saleForecast(statement(500, 50_000), 320)).toEqual({ live_kg: 500, break_even: 300, sale: 160_000, profit: 10_000, profit_per_bird: 10 });
});

test("a batch that has already paid for itself breaks even at 0", () => {
  expect(saleForecast(statement(100, 250_000), 0)).toMatchObject({ break_even: 0, profit: 50_000 });
});

test("no forecast with no birds left, or only the Day-1 weight", () => {
  expect(saleForecast(statement(0, 0), 250)).toBeNull();
  expect(saleForecast(statement(500, 0, 1), 250)).toBeNull();
});

test("costs per chick placed add up to the total", () => {
  const c = costPerPlaced(statement(500, 0))!;
  expect(c).toMatchObject({ FEED: 100, CHICKS: 50, SHARED: 40, TOTAL: 200 });
});
