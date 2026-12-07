import { batchAge, cycleDay } from "../cycle-day";
import type { Batch } from "../types";

export type CompareBatch = Pick<Batch, "id" | "batch_code" | "status" | "starting_date" | "actual_end_date" | "initial_chick_count">;
export type CompareRow = { day: number } & Record<string, number>;

/** Who to compare against: the other running batches, then the latest finished ones.
 *  At most four, because the palette has four colours; running batches win the spots. */
export function pickPeers<B extends CompareBatch>(current: B, all: B[], finished = 3, max = 4): B[] {
  const newestFirst = (a: B, b: B) => b.starting_date.localeCompare(a.starting_date);
  const others = all.filter((b) => b.id !== current.id);
  const running = others.filter((b) => b.status === "RUNNING").sort(newestFirst);
  const done = others.filter((b) => b.status !== "RUNNING").sort(newestFirst).slice(0, finished);
  return [...running, ...done].slice(0, max);
}

/** One row per batch day. For each batch: `<id>:day` deaths that day and `<id>:cum` the running total,
 *  both as % of chicks placed, plus `<id>:dayN` / `<id>:cumN` as bird counts for the tooltip.
 *  A batch's keys stop at its age (today if running, its end date if not), so its line ends there. */
export function compareRows(
  batches: CompareBatch[],
  logsByBatch: Record<string, { date: string; count_died: number }[]>,
  now: Date = new Date(),
): CompareRow[] {
  const ages = batches.map((b) => batchAge(b, now));
  const rows: CompareRow[] = Array.from({ length: Math.max(1, ...ages) }, (_, i) => ({ day: i + 1 }) as CompareRow);
  batches.forEach((b, n) => {
    const age = ages[n]!;
    const perDay = new Array<number>(age).fill(0);
    for (const log of logsByBatch[b.id] ?? []) {
      perDay[Math.min(cycleDay(b.starting_date, new Date(log.date)), age) - 1]! += log.count_died;
    }
    const pct = (v: number) => (b.initial_chick_count > 0 ? (v / b.initial_chick_count) * 100 : 0);
    let cum = 0;
    perDay.forEach((died, i) => {
      cum += died;
      Object.assign(rows[i]!, {
        [`${b.id}:day`]: pct(died),
        [`${b.id}:cum`]: pct(cum),
        [`${b.id}:dayN`]: died,
        [`${b.id}:cumN`]: cum,
      });
    });
  });
  return rows;
}
