/**
 * Runs `fn` on each row one at a time (no bulk endpoints exist; one-by-one stays clear of the rate limiter)
 * and keeps going past failures, so one row still in use doesn't stop the rest.
 * ponytail: per-row requests; add bulk endpoints if selections ever run to hundreds.
 */
export async function runEach<T>(rows: T[], fn: (row: T) => Promise<unknown>) {
  const done: T[] = [];
  const failed: { row: T; error: Error }[] = [];
  for (const row of rows) {
    try {
      await fn(row);
      done.push(row);
    } catch (error) {
      failed.push({ row, error: error as Error });
    }
  }
  return { done, failed };
}

/** "Feed", "Feed and Litter", "Feed, Litter and 3 more". */
export function nameList(names: string[]) {
  if (names.length <= 2) return names.join(" and ");
  if (names.length === 3) return `${names[0]}, ${names[1]} and ${names[2]}`;
  return `${names[0]}, ${names[1]} and ${names.length - 2} more`;
}
