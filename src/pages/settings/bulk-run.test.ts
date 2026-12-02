// Run with `bun test src/pages/settings`.
import { expect, test } from "bun:test";
import { nameList, runEach } from "./bulk-run";

test("runEach keeps going past a failure and reports both sides", async () => {
  const seen: number[] = [];
  const { done, failed } = await runEach([1, 2, 3], async (n) => {
    seen.push(n);
    if (n === 2) throw new Error("in use");
  });
  expect(seen).toEqual([1, 2, 3]);
  expect(done).toEqual([1, 3]);
  expect(failed.map((f) => [f.row, f.error.message])).toEqual([[2, "in use"]]);
});

test("nameList", () => {
  expect(nameList(["Feed"])).toBe("Feed");
  expect(nameList(["Feed", "Litter"])).toBe("Feed and Litter");
  expect(nameList(["A", "B", "C"])).toBe("A, B and C");
  expect(nameList(["A", "B", "C", "D", "E"])).toBe("A, B and 3 more");
});
