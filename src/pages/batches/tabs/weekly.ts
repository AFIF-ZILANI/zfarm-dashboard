/** One day's feed against the birds alive that morning. */
export type FeedDay = { day: number; feed_kg: number; birds: number };

/** One day of GET /analytics/batches/:id/stock `daily`. */
export type DayRow = FeedDay & {
  feed_cost: number;
  medicine_cost: number;
  vaccine_cost: number;
  other_cost: number;
};

export type WeekRow = {
  week: number;
  feed_cost: number;
  medicine_cost: number;
  vaccine_cost: number;
  other_cost: number;
  feed_kg: number;
};

const r2 = (n: number) => Number(n.toFixed(2));

/** Costs by week of the batch (days 1-7 = week 1). */
export function toWeeks(daily: DayRow[]): WeekRow[] {
  const weeks = new Map<number, WeekRow>();
  for (const d of daily) {
    const week = Math.ceil(d.day / 7);
    const w = weeks.get(week) ?? {
      week,
      feed_cost: 0,
      medicine_cost: 0,
      vaccine_cost: 0,
      other_cost: 0,
      feed_kg: 0,
    };
    w.feed_cost += d.feed_cost;
    w.medicine_cost += d.medicine_cost;
    w.vaccine_cost += d.vaccine_cost;
    w.other_cost += d.other_cost;
    w.feed_kg += d.feed_kg;
    weeks.set(week, w);
  }
  return [...weeks.values()].map((w) => ({
    ...w,
    feed_cost: r2(w.feed_cost),
    medicine_cost: r2(w.medicine_cost),
    vaccine_cost: r2(w.vaccine_cost),
    other_cost: r2(w.other_cost),
    feed_kg: Number(w.feed_kg.toFixed(3)),
  }));
}

export type FeedPeriod = {
  /** First and last day of the batch the period covers (a partial last period ends at the last day so far). */
  from: number;
  to: number;
  feed_kg: number;
  /** Average grams per live bird per day over the period; null with no feed or no birds. */
  feed_g_per_bird: number | null;
};

/** Feed only, grouped into blocks of `size` days of the batch (1 = daily, 7 = weekly, 10, 30 = monthly).
 * The rate divides by bird-days (each day's live birds, summed), so a partial last period isn't diluted and
 * a weekly entry still reads as a daily rate. */
export function toFeedPeriods(daily: FeedDay[], size: number): FeedPeriod[] {
  const periods = new Map<number, FeedPeriod & { birdDays: number }>();
  for (const d of daily) {
    const key = Math.ceil(d.day / size);
    const p = periods.get(key) ?? { from: d.day, to: d.day, feed_kg: 0, feed_g_per_bird: null, birdDays: 0 };
    p.to = d.day;
    p.feed_kg += d.feed_kg;
    p.birdDays += d.birds;
    periods.set(key, p);
  }
  return [...periods.values()].map(({ birdDays, ...p }) => ({
    ...p,
    feed_kg: Number(p.feed_kg.toFixed(3)),
    feed_g_per_bird: birdDays > 0 && p.feed_kg > 0 ? Math.round((p.feed_kg * 1000) / birdDays) : null,
  }));
}
