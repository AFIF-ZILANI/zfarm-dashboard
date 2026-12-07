// Run with `bun test src/pages/batches/tabs`.
import { expect, test } from "bun:test";
import { compareRows, pickPeers, type CompareBatch } from "./mortality-compare";

const batch = (id: string, status: CompareBatch["status"], start: string, end: string | null = null): CompareBatch => ({
  id,
  batch_code: id,
  status,
  starting_date: `${start}T00:00:00.000Z`,
  actual_end_date: end && `${end}T00:00:00.000Z`,
  initial_chick_count: 1000,
});

test("peers: other running batches first, then the newest finished ones, four at most", () => {
  const me = batch("me", "RUNNING", "2026-11-01");
  const all = [
    me,
    batch("run", "RUNNING", "2026-10-01"),
    batch("old", "CLOSED", "2026-01-01", "2026-03-01"),
    batch("sold", "SOLD", "2026-07-01", "2026-09-01"),
    batch("mid", "CLOSED", "2026-04-01", "2026-06-01"),
    batch("older", "CLOSED", "2025-10-01", "2025-12-01"),
  ];
  expect(pickPeers(me, all).map((b) => b.id)).toEqual(["run", "sold", "mid", "old"]);
});

test("rows: per-day and running %, each batch stops at its own age", () => {
  const now = new Date("2026-11-03T12:00:00.000Z"); // Day 3 of a batch placed 1 Nov
  const running = batch("a", "RUNNING", "2026-11-01");
  const done = batch("b", "CLOSED", "2026-01-01", "2026-01-05"); // ended on its Day 5
  const rows = compareRows([running, done], {
    a: [
      { date: "2026-11-01T10:00:00.000Z", count_died: 10 },
      { date: "2026-11-03T10:00:00.000Z", count_died: 5 },
    ],
    b: [{ date: "2026-01-02T10:00:00.000Z", count_died: 20 }],
  }, now);

  expect(rows.length).toBe(5);
  expect(rows.map((r) => r["a:cum"])).toEqual([1, 1, 1.5, undefined, undefined] as number[]);
  expect(rows[2]!["a:dayN"]).toBe(5);
  expect(rows.map((r) => r["b:cumN"])).toEqual([0, 20, 20, 20, 20]);
});
