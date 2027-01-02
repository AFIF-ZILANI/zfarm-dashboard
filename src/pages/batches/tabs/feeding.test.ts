// Run with `bun test src/pages/batches`.
import { expect, test } from "bun:test";
import { comparePoints, extraKg, feedDrops, feedGaps, feedRate, recentDailyKg, settledDays } from "./feeding";
import type { DayRow } from "./weekly";

const days = (kg: number[], birds = 1000): DayRow[] =>
  kg.map((feed_kg, i) => ({ day: i + 1, feed_kg, birds, feed_cost: feed_kg * 50, medicine_cost: 0, vaccine_cost: 0, other_cost: 0 }));
const weighing = (day: number, feed_kg: number, gain_kg: number) => ({
  day,
  feed_kg,
  gain_kg,
  fcr: gain_kg > 0 ? feed_kg / gain_kg : null,
  avg_weight_g: 100,
});

test("three empty days in a row are a hole; two aren't, nor are days after the birds have gone", () => {
  expect(feedGaps(days([0, 0, 50, 0, 0, 0, 50]))).toEqual([{ from: 4, to: 6 }]);
  expect(feedGaps(days([50, 0, 0, 0]))).toEqual([{ from: 2, to: 4 }]); // still open at the end
  expect(feedGaps(days([0, 0, 0, 0], 0))).toEqual([]);
  expect(feedGaps([])).toEqual([]);
});

test("a running batch leaves out today", () => {
  expect(settledDays(days([1, 2, 3]), true)).toHaveLength(2);
  expect(settledDays(days([1, 2, 3]), false)).toHaveLength(3);
});

test("a drop needs six recorded days, and overlapping days are one drop", () => {
  const flat = Array.from({ length: 12 }, () => 100);
  expect(feedDrops(days(flat))).toEqual([]);
  expect(feedDrops(days([...flat, 60, 60, 60]))).toEqual([{ from: 13, to: 15, percent: 40 }]);
  expect(feedDrops(days([...flat, 60, 0, 60]))).toEqual([]); // day 14 not recorded: can't tell
  expect(feedDrops(days([...flat, 400, 100, 100, 60, 60, 60]))).toEqual([]); // four days' feed entered on day 13
  // Selling half the flock halves the feed, not the feed per bird.
  const sold = days([...flat, 50, 50, 50]).map((d) => (d.day > 12 ? { ...d, birds: 500 } : d));
  expect(feedDrops(sold)).toEqual([]);
});

test("each extra kg is the change between weighings, held back where records are missing", () => {
  const daily = days(Array.from({ length: 21 }, () => 10));
  const w = [weighing(1, 0, 0), weighing(8, 70, 50), weighing(15, 140, 75)];
  const rows = extraKg(w, daily, [], true);
  expect(rows.map((r) => [r.from, r.to, r.feed_per_kg, r.cost_per_kg])).toEqual([
    [1, 7, 1.4, 70],
    [8, 14, 2.8, 140],
  ]);
  expect(extraKg(w, daily, [{ from: 9, to: 12 }], true)[1]).toMatchObject({ feed_per_kg: null, cost_per_kg: null, missing: true });
  expect(extraKg(w, daily, [], false)[0]).toMatchObject({ feed_per_kg: 1.4, cost_per_kg: null });
  // Lost weight between weighings: no such thing as feed per extra kg.
  expect(extraKg([weighing(1, 0, 0), weighing(8, 70, -5)], daily, [], true)[0]!.feed_per_kg).toBeNull();
});

test("rates skip days with no birds on record", () => {
  const daily = days([100, 100]).map((d) => (d.day === 1 ? { ...d, birds: 0 } : d));
  expect(feedRate(daily, { from: 1, to: 2 })).toBe(100);
});

test("recent use needs an unbroken week", () => {
  expect(recentDailyKg(days([10, 10, 10, 10, 10, 10, 10]), [])).toBe(10);
  expect(recentDailyKg(days([10, 10, 10, 10, 0, 0, 0]), [{ from: 5, to: 7 }])).toBeNull();
  expect(recentDailyKg([], [])).toBeNull();
});

test("comparison: feed figures stop at the first hole, weight carries on", () => {
  const daily = days([...Array(7).fill(10), 0, 0, 0, ...Array(4).fill(10)]);
  const w = [weighing(1, 0, 0), weighing(8, 70, 50), weighing(15, 110, 100)];
  expect(comparePoints("fcr", w, daily)).toEqual([{ day: 8, value: 1.4 }]);
  expect(comparePoints("weight", w, daily).map((p) => p.day)).toEqual([1, 8, 15]);
  expect(comparePoints("rate", w, daily)).toEqual([{ day: 7, value: 10 }]);
});
