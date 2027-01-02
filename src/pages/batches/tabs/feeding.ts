import { toFeedPeriods, type DayRow, type FeedDay, type FeedPeriod } from "./weekly";

/** This many days in a row with birds but no feed record is a hole in the records, not a skipped entry:
 *  young chicks finish a bag over a day or two. */
const GAP_DAYS = 3;
/** Feed per bird this far under the three days before is worth a look; whole-bag entries alone move it less. */
const DROP = 0.2;
const DROP_WINDOW = 3;

export type Span = { from: number; to: number };
const overlaps = (a: Span, b: Span) => a.from <= b.to && b.from <= a.to;

/** Days whose feed is settled: today's is still being recorded, so a running batch stops at yesterday. */
export const settledDays = <D extends FeedDay>(daily: D[], running: boolean): D[] => (running ? daily.slice(0, -1) : daily);

/** Runs of GAP_DAYS or more with birds alive and no feed recorded. */
export function feedGaps(daily: FeedDay[]): Span[] {
  const gaps: Span[] = [];
  let from: number | null = null;
  const close = (to: number) => {
    if (from !== null && to - from + 1 >= GAP_DAYS) gaps.push({ from, to });
    from = null;
  };
  for (const d of daily) {
    if (d.feed_kg === 0 && d.birds > 0) from ??= d.day;
    else close(d.day - 1);
  }
  close(daily.at(-1)?.day ?? 0);
  return gaps;
}

export type FeedWeek = FeedPeriod & { full: boolean; missing: boolean };

/** Weeks of the batch. `missing`: a hole in the records touches the week, so its rate reads too low. */
export function feedWeeks(daily: FeedDay[], gaps: Span[]): FeedWeek[] {
  return toFeedPeriods(daily, 7).map((w) => ({
    ...w,
    full: w.to - w.from === 6,
    missing: gaps.some((g) => overlaps(g, w)),
  }));
}

/** Grams per bird per day over some days, counting only days with birds on record. */
export function feedRate(daily: FeedDay[], span: Span): number | null {
  const days = daily.filter((d) => d.day >= span.from && d.day <= span.to && d.birds > 0);
  const birdDays = days.reduce((s, d) => s + d.birds, 0);
  const kg = days.reduce((s, d) => s + d.feed_kg, 0);
  return birdDays > 0 && kg > 0 ? Math.round((kg * 1000) / birdDays) : null;
}

export type Drop = Span & { percent: number };

/** Three days that fell well under the three before, every one of the six recorded. Days that overlap are
 *  one drop: the worst of them. */
export function feedDrops(daily: FeedDay[]): Drop[] {
  const drops: Drop[] = [];
  // The first week is too small and uneven to judge.
  for (let i = 7 + 2 * DROP_WINDOW; i <= daily.length; i++) {
    const six = daily.slice(i - 2 * DROP_WINDOW, i);
    if (six.some((d) => d.feed_kg <= 0 || d.birds <= 0)) continue;
    // Several days' feed entered on one day isn't a daily figure, and the days after it would read as a drop.
    const before = six.slice(0, DROP_WINDOW).map((d) => d.feed_kg);
    if (Math.max(...before) > 2 * Math.min(...before)) continue;
    const rate = (days: FeedDay[]) => days.reduce((s, d) => s + d.feed_kg, 0) / days.reduce((s, d) => s + d.birds, 0);
    const percent = Math.round((1 - rate(six.slice(DROP_WINDOW)) / rate(six.slice(0, DROP_WINDOW))) * 100);
    if (percent < DROP * 100) continue;
    const drop = { from: six[DROP_WINDOW]!.day, to: six.at(-1)!.day, percent };
    const last = drops.at(-1);
    if (!last || !overlaps(last, drop)) drops.push(drop);
    else if (percent > last.percent) drops[drops.length - 1] = drop;
  }
  return drops;
}

type Weighing = { day: number | null; gain_kg: number | null; feed_kg: number | null; fcr: number | null; avg_weight_g: number | null };

export type ExtraKg = Span & {
  feed_kg: number;
  gain_kg: number;
  /** kg of feed for each kg the flock gained between the two weighings; null when it can't be trusted. */
  feed_per_kg: number | null;
  cost_per_kg: number | null;
  missing: boolean;
};

/** Between one weighing and the next: what each extra kg took. Not an FCR (that always counts from Day 1,
 *  lib/batch-snapshot on the server) -- it uses the same feed and gain, just the change in them. */
export function extraKg(weighings: Weighing[], daily: DayRow[], gaps: Span[], costKnown: boolean): ExtraKg[] {
  const out: ExtraKg[] = [];
  for (const [i, w] of weighings.entries()) {
    const prev = weighings[i - 1];
    if (!prev || prev.day === null || w.day === null) continue;
    if (w.gain_kg === null || prev.gain_kg === null || w.feed_kg === null || prev.feed_kg === null) continue;
    const span = { from: prev.day, to: w.day - 1 };
    const feed_kg = w.feed_kg - prev.feed_kg;
    const gain_kg = w.gain_kg - prev.gain_kg;
    const missing = gaps.some((g) => overlaps(g, span));
    const ok = !missing && gain_kg > 0 && feed_kg > 0;
    const cost = daily.filter((d) => d.day >= span.from && d.day <= span.to).reduce((s, d) => s + d.feed_cost, 0);
    out.push({
      ...span,
      feed_kg,
      gain_kg,
      feed_per_kg: ok ? Number((feed_kg / gain_kg).toFixed(2)) : null,
      cost_per_kg: ok && costKnown ? Math.round(cost / gain_kg) : null,
      missing,
    });
  }
  return out;
}

/** Average kg a day over the last 7 settled days, or null when a day in them has no usable record run. */
export function recentDailyKg(daily: FeedDay[], gaps: Span[]): number | null {
  const last = daily.slice(-7);
  const first = last[0];
  if (!first || gaps.some((g) => overlaps(g, { from: first.day, to: last.at(-1)!.day }))) return null;
  const kg = last.reduce((s, d) => s + d.feed_kg, 0) / last.length;
  return kg > 0 ? kg : null;
}

export type Metric = "fcr" | "weight" | "rate";

/** One batch's points for the comparison, by batch day. Feed figures stop at the batch's first hole in the
 *  records -- past it they'd look better than they were. Weight doesn't depend on feed, so it runs on. */
export function comparePoints(metric: Metric, weighings: Weighing[], daily: FeedDay[]): { day: number; value: number }[] {
  const gaps = feedGaps(daily);
  const firstGap = gaps[0]?.from ?? Infinity;
  if (metric === "rate")
    return feedWeeks(daily, gaps).flatMap((w) =>
      w.full && w.to < firstGap && w.feed_g_per_bird !== null ? [{ day: w.to, value: w.feed_g_per_bird }] : [],
    );
  return weighings.flatMap((w) => {
    if (w.day === null) return [];
    if (metric === "weight") return w.avg_weight_g === null ? [] : [{ day: w.day, value: Math.round(w.avg_weight_g) }];
    // Weighed day 8 counts the feed of days 1-7, so a hole starting on day 8 doesn't touch it.
    return w.fcr === null || w.day > firstGap ? [] : [{ day: w.day, value: Number(w.fcr.toFixed(2)) }];
  });
}
