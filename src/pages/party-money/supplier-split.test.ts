// Run with `bun test src/pages/party-money`. Same vectors as server/src/lib/supplier-split.test.ts.
import { expect, test } from "bun:test";
import { advanceToUse, splitBody, splitOldestFirst, splitProblem, type Party } from "./supplier-split";

const run = (amount: number, opening: number, dues: number[]) => {
  const r = splitOldestFirst(amount, opening, dues.map((due, i) => ({ id: String(i), due })));
  return [r.opening, Object.values(r.bills), r.advance];
};
test("old balance, then oldest bills, then advance", () => {
  expect(run(50000, 30000, [])).toEqual([30000, [], 20000]);
  expect(run(50000, 10000, [25000, 40000])).toEqual([10000, [25000, 15000], 0]);
  expect(run(500, 0, [0, 500])).toEqual([0, [500], 0]);
  expect(run(0, 100, [100])).toEqual([0, [], 0]);
});
test("paisa add up exactly", () => {
  expect(run(0.3, 0, [0.1, 0.2])).toEqual([0, [0.1, 0.2], 0]);
  expect(run(100, 0, [33.33, 33.33, 33.33])).toEqual([0, [33.33, 33.33, 33.33], 0.01]);
  expect(run(1.1, 0.7, [0.4])).toEqual([0.7, [0.4], 0]);
});
const bills = [{ id: "a", due: 100 }];
const check = (amount: number, opening: number, a: number, party: Party = "supplier") =>
  splitProblem(amount, 50, bills, { opening, bills: { a } }, party);
test("what's wrong with an edited split", () => {
  expect(check(150, 50, 100)).toBeNull();
  expect(check(200, 0, 0)).toBeNull();
  expect(check(0.3, 0.1, 0.2)).toBeNull();
  expect(check(140, 50, 100)).toBe("The parts add up to more than ৳140.");
  expect(check(500, 51, 0)).toBe("Only ৳50 of the old balance is left.");
  expect(check(500, 0, 100.01)).toBe("Only ৳100 is due on that bill.");
  expect(check(500, -1, 0)).toBe("A part can't be below zero.");
});
test("a customer's split problems say sale and owed before FMS", () => {
  expect(check(150, 50, 100, "customer")).toBeNull();
  expect(check(140, 50, 100, "customer")).toBe("The parts add up to more than ৳140.");
  expect(check(500, 51, 0, "customer")).toBe("Only ৳50 of what was owed before FMS is left.");
  expect(check(500, 0, 100.01, "customer")).toBe("Only ৳100 is due on that sale.");
  expect(check(500, -1, 0, "customer")).toBe("A part can't be below zero.");
});
test("how much of the advance a new bill can use", () => {
  expect(advanceToUse(75000, 0, 20000, true)).toBe(20000);
  expect(advanceToUse(75000, 60000, 20000, true)).toBe(15000);
  expect(advanceToUse(75000, 75000, 20000, true)).toBe(0);
  expect(advanceToUse(75000, 80000, 20000, true)).toBe(0);
  expect(advanceToUse(0.3, 0.1, 5, true)).toBe(0.2);
  expect(advanceToUse(75000, 0, 20000, false)).toBe(0);
  expect(advanceToUse(NaN, 0, 20000, true)).toBe(0);
});
test("the split as each server takes it", () => {
  const split = { opening: 30, bills: { a: 20, b: 0, c: 5 } };
  expect(splitBody("supplier", split, new Map())).toEqual({
    opening: 30,
    bills: [
      { purchase_id: "a", amount: 20 },
      { purchase_id: "c", amount: 5 },
    ],
  });
  const refTypes = new Map([["a", "SALE"], ["b", "SALE"], ["c", "BIRD_SALE"]]);
  expect(splitBody("customer", split, refTypes)).toEqual([
    { ref_type: "CUSTOMER_OPENING", ref_id: null, amount: 30 },
    { ref_type: "SALE", ref_id: "a", amount: 20 },
    { ref_type: "BIRD_SALE", ref_id: "c", amount: 5 },
  ]);
  // Nothing named: all of it stays an advance.
  expect(splitBody("supplier", { opening: 0, bills: {} }, new Map())).toEqual({ bills: [] });
  expect(splitBody("customer", { opening: 0, bills: {} }, new Map())).toEqual([]);
});
