// Run with `bun test src/pages/batches`.
import { expect, test } from "bun:test";
import { toFeedPeriods, toWeeks, type DayRow } from "./weekly";

const day = (d: number, feed_kg: number, birds: number, feed_cost = 0): DayRow => ({
  day: d,
  feed_cost,
  medicine_cost: 0,
  vaccine_cost: 0,
  other_cost: 0,
  feed_kg,
  birds,
});

test("a week's costs and feed add up, wherever in the week they were recorded", () => {
  const daily = [1, 2, 3, 4, 5, 6].map((d) => day(d, 0, 100)).concat(day(7, 70, 100, 3500), day(8, 20, 100));
  expect(toWeeks(daily)).toEqual([
    { week: 1, feed_cost: 3500, medicine_cost: 0, vaccine_cost: 0, other_cost: 0, feed_kg: 70 },
    { week: 2, feed_cost: 0, medicine_cost: 0, vaccine_cost: 0, other_cost: 0, feed_kg: 20 },
  ]);
});

test("feed per bird spreads over bird-days; no feed has no rate", () => {
  const daily = [1, 2, 3, 4, 5, 6, 7].map((d) => day(d, 0, 100)).concat(day(8, 20, 100), day(9, 0, 100));
  const [w1, w2] = toFeedPeriods(daily, 7);
  expect(w1!.feed_g_per_bird).toBeNull();
  expect(w2).toMatchObject({ from: 8, to: 9, feed_kg: 20, feed_g_per_bird: 100 }); // 20 kg / 200 bird-days
});

test("feed periods group by block size; the last block stops at the last day so far", () => {
  const daily = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((d) => day(d, d === 3 ? 30 : d === 11 ? 20 : 0, 100));
  expect(toFeedPeriods(daily, 1)).toHaveLength(12);
  expect(toFeedPeriods(daily, 10)).toEqual([
    { from: 1, to: 10, feed_kg: 30, feed_g_per_bird: 30 }, // 30 kg / 1000 bird-days
    { from: 11, to: 12, feed_kg: 20, feed_g_per_bird: 100 }, // 20 kg / 200 bird-days
  ]);
});

