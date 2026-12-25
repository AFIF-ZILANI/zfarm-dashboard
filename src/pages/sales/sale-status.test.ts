// Run with `bun test src/pages/sales`.
import { expect, test } from "bun:test";
import { saleStatus } from "./sale-status";

const sale = (over: Partial<Parameters<typeof saleStatus>[0]> = {}) => ({
  status: "ACTIVE" as const,
  total: "900.00",
  returned_total: "0.00",
  paid: "0.00",
  due: "900.00",
  ...over,
});
const labels = (over?: Partial<Parameters<typeof saleStatus>[0]>) => saleStatus(sale(over)).map((c) => c.label);

test("nothing paid is Unpaid, some paid is Part paid, nothing due is Paid", () => {
  expect(labels()).toEqual(["Unpaid"]);
  expect(labels({ paid: "300.00", due: "600.00" })).toEqual(["Part paid"]);
  expect(labels({ paid: "900.00", due: "0.00" })).toEqual(["Paid"]);
});

test("Cancelled wins over everything else", () => {
  expect(labels({ status: "CANCELLED", returned_total: "900.00", due: "0.00" })).toEqual(["Cancelled"]);
  expect(labels({ status: "CANCELLED", paid: "900.00", due: "0.00" })).toEqual(["Cancelled"]);
});

test("a sale returned in part carries a second chip beside its money one", () => {
  expect(labels({ returned_total: "180.00", paid: "300.00", due: "420.00" })).toEqual(["Part paid", "Returned part"]);
  // Paid in full, one bag back and refunded: still Paid.
  expect(labels({ returned_total: "180.00", paid: "720.00", due: "0.00" })).toEqual(["Paid", "Returned part"]);
});

test("a sale returned in full reads Returned, never Paid", () => {
  expect(labels({ returned_total: "900.00", due: "0.00" })).toEqual(["Returned"]);
  expect(labels({ returned_total: "900.00", paid: "0.00", due: "0.00" })).not.toContain("Paid");
});

test("tones: paid is green, owing is amber, returned and cancelled never look like good news", () => {
  expect(saleStatus(sale({ paid: "900.00", due: "0.00" }))[0]!.tone).toBe("success");
  expect(saleStatus(sale())[0]!.tone).toBe("warning");
  expect(saleStatus(sale({ status: "CANCELLED" }))[0]!.tone).toBe("critical");
  expect(saleStatus(sale({ returned_total: "900.00", due: "0.00" }))[0]!.tone).toBe("neutral");
});

test("a sale waiting for its price reads Price pending, not Paid, until it is priced", () => {
  expect(labels({ price_pending: true, paid: "0.00", due: "0.00" })).toEqual(["Price pending"]);
  expect(labels({ price_pending: true, status: "CANCELLED" })).toEqual(["Cancelled"]);
});
