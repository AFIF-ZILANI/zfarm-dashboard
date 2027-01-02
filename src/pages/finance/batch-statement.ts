import { formatTk } from "../../lib/utils";
import type { BatchStatement, StatementSection } from "./types";

export const SECTION_ORDER: StatementSection[] = ["CHICKS", "FEED", "HEALTH", "SUPPLIES", "DIRECT", "DEPRECIATION"];
export const SECTION_LABEL: Record<StatementSection, string> = {
  CHICKS: "Chicks",
  FEED: "Feed",
  HEALTH: "Medicine, vaccines & supplements",
  SUPPLIES: "Bedding & other supplies",
  DIRECT: "Direct expenses",
  DEPRECIATION: "Equipment depreciation",
};

/** Everything taken off revenue to reach net profit: batch costs, the stock sold on other sales, and the farm-wide share. */
export const totalCost = (s: BatchStatement) => s.costs + s.other_sales_cost + s.shared_costs.total;
export const pct = (v: number | null) => (v === null ? "—" : `${(v * 100).toFixed(1)}%`);
export const signed = (v: number) => (v < 0 ? `−${formatTk(-v)}` : formatTk(v));
export const maybe = (v: number | null) => (v === null ? "—" : signed(v));
/** Per bird sold only means something once the batch is sold: mid-batch, costs for every bird sit against the
 * few sold so far. */
export const profitPerBird = (s: BatchStatement) => (s.batch.status === "RUNNING" ? null : s.per_unit.profit_per_bird);
/** A running batch with no sales yet is spending, not losing: its "profit" is just its costs so far. */
export const noSalesYet = (s: BatchStatement) => s.batch.status === "RUNNING" && s.revenue.net === 0;

export type SaleForecast = {
  live_kg: number;
  /** Price per kg for the birds left that covers everything spent and not yet earned back; 0 = already covered. */
  break_even: number;
  /** At the price asked about: what the birds left would bring, and where the batch would end. */
  sale: number;
  profit: number;
  profit_per_bird: number;
};

/** What selling every bird left today would do, at their latest weighed average. null with no birds left or
 *  no weighing since Day 1. Costs still to come (feed until the sale, depreciation at close) aren't in it. */
export function saleForecast(s: BatchStatement, price: number): SaleForecast | null {
  const weighed = s.snapshot.weighings.findLast((w) => w.day !== null && w.day > 1 && w.avg_weight_g !== null);
  if (s.birds.live <= 0 || !weighed?.avg_weight_g) return null;
  const live_kg = (s.birds.live * weighed.avg_weight_g) / 1000;
  const uncovered = totalCost(s) - s.revenue.net;
  const sale = live_kg * price;
  const profit = sale - uncovered;
  return {
    live_kg,
    break_even: Math.max(uncovered / live_kg, 0),
    sale,
    profit,
    profit_per_bird: profit / (s.birds.sold + s.birds.live),
  };
}

/** Each cost spread over the chicks placed, so batches of any size compare. */
export function costPerPlaced(s: BatchStatement): Record<StatementSection | "SHARED" | "TOTAL", number> | null {
  const placed = s.birds.placed;
  if (placed <= 0) return null;
  const of = (sec: StatementSection) => s.cost_lines.filter((l) => l.section === sec).reduce((a, l) => a + l.amount, 0) / placed;
  return {
    CHICKS: of("CHICKS"),
    FEED: of("FEED"),
    HEALTH: of("HEALTH"),
    SUPPLIES: of("SUPPLIES"),
    DIRECT: of("DIRECT"),
    DEPRECIATION: of("DEPRECIATION"),
    SHARED: s.shared_costs.total / placed,
    TOTAL: totalCost(s) / placed,
  };
}
