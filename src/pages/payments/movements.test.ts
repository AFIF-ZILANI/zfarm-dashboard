// Run with `bun test src/pages/payments`
import { expect, test } from "bun:test";
import { bookedBySystem, settledElsewhere } from "../finance/types";
import { accountsOf, flowOf, groupPayments, kindOf, signOf, totals } from "./movements";
import { KIND_LABEL, NO_BILL_KINDS, PAYMENT_REF_TYPES, type Payment } from "./types";

const row = (over = {}) => ({
  direction: "OUTGOING" as const, ref_type: "PURCHASE" as const, amount: "100", from_instrument_id: "a", to_instrument_id: null, ...over,
});
const transfer = row({ ref_type: "TRANSFER", to_instrument_id: "b" });
const capital = row({ direction: "INCOMING", ref_type: "OWNER_CAPITAL", from_instrument_id: null, to_instrument_id: "b" });
const label = (id: string | null) => ({ a: "Cash", b: "Bank" })[id ?? ""] ?? "—";

test("a transfer is neither money in nor out and carries no sign", () => {
  expect([flowOf(row()), flowOf(capital), flowOf(transfer)]).toEqual(["OUT", "IN", "MOVED"]);
  expect([signOf(row()), signOf(capital), signOf(transfer)]).toEqual(["−", "+", ""]);
});
test("a transfer names both its accounts, the right way round", () => {
  expect(accountsOf(row(), label)).toBe("from Cash");
  expect(accountsOf(capital, label)).toBe("into Bank");
  expect(accountsOf(transfer, label)).toBe("Cash → Bank");
});
test("totals leave transfers out", () => {
  expect(totals([row(), capital, transfer])).toEqual({ incoming: 100, outgoing: 100 });
});
test("every kind has a label", () => {
  for (const k of [...PAYMENT_REF_TYPES, ...NO_BILL_KINDS, "LOAN", "PAYROLL", "SUPPLIER_OPENING", "SUPPLIER_ADVANCE", "CUSTOMER_OPENING", "CUSTOMER_ADVANCE", "SALE_REFUND"] as const) expect(KIND_LABEL[k]).toBeTruthy();
});
test("an equipment write-off is never offered for payment, nor picked by hand", () => {
  expect(settledElsewhere("EQUIPMENT_WRITE_OFF")).toBe(true);
  expect(bookedBySystem("EQUIPMENT_WRITE_OFF")).toBe(true);
  expect(bookedBySystem("LOAN_INTEREST")).toBe(true);
  expect(bookedBySystem("ELECTRICITY")).toBe(false);
});
test("payroll and loan interest expenses are never offered for payment", () => {
  for (const c of ["SALARY", "FESTIVAL_BONUS", "SALARY_TRANSFER_FEE", "LOAN_INTEREST"]) expect(settledElsewhere(c)).toBe(true);
  expect(settledElsewhere("ELECTRICITY")).toBe(false);
});

test("one supplier payment is one line, where its first part was", () => {
  const part = (id: string, amount: string, group: string | null, ref_type = "PURCHASE") =>
    ({ ...row(), id, amount, ref_type, supplier_payment_id: group }) as unknown as Payment;
  const rows = [part("1", "30.10", "g"), part("2", "5", null), part("3", "20.20", "g", "SUPPLIER_ADVANCE"), part("4", "7", "h")];
  const out = groupPayments(rows);
  expect(out.map((r) => [r.id, r.amount, r.parts.map((p) => p.id)])).toEqual([
    ["1", "50.30", ["1", "3"]],
    ["2", "5", ["2"]],
    ["4", "7", ["4"]],
  ]);
  expect(totals(out)).toEqual(totals(rows));
});
test("a supplier's money is named for what happened, not for its parts", () => {
  const p = (over = {}, parts = 1) => ({ ...row(over), parts: Array(parts).fill(row(over)) }) as unknown as Parameters<typeof kindOf>[0];
  expect(kindOf(p({ ref_type: "PURCHASE", supplier_payment_id: "g" }, 3))).toBe("Supplier payment");
  expect(kindOf(p({ ref_type: "SUPPLIER_ADVANCE", supplier_payment_id: "g" }))).toBe("Supplier advance");
  expect(kindOf(p({ ref_type: "SUPPLIER_ADVANCE", supplier_payment_id: "g", direction: "INCOMING" }))).toBe("Supplier refund");
  expect(kindOf(p({ ref_type: "PURCHASE", supplier_payment_id: null }))).toBe("Purchase");
});

test("one amount received from a customer is one line, apart from a supplier payment with the same shape", () => {
  const part = (id: string, amount: string, over = {}) =>
    ({ ...row({ direction: "INCOMING" }), id, amount, ref_type: "SALE", supplier_payment_id: null, customer_payment_id: null, ...over }) as unknown as Payment;
  const rows = [
    part("1", "30.10", { customer_payment_id: "c" }),
    part("2", "5"),
    part("3", "20.20", { customer_payment_id: "c", ref_type: "CUSTOMER_ADVANCE" }),
    part("4", "7", { supplier_payment_id: "s" }),
    part("5", "1.10", { supplier_payment_id: "s" }),
  ];
  const out = groupPayments(rows);
  expect(out.map((r) => [r.id, r.amount, r.parts.map((p) => p.id)])).toEqual([
    ["1", "50.30", ["1", "3"]],
    ["2", "5", ["2"]],
    ["4", "8.10", ["4", "5"]],
  ]);
  expect(totals(out)).toEqual(totals(rows));
});
test("a customer's money is named for what happened", () => {
  const p = (over = {}, parts = 1) => ({ ...row(over), parts: Array(parts).fill(row(over)) }) as unknown as Parameters<typeof kindOf>[0];
  expect(kindOf(p({ direction: "INCOMING", ref_type: "SALE", customer_payment_id: "c" }, 2))).toBe("Customer payment");
  expect(kindOf(p({ direction: "INCOMING", ref_type: "CUSTOMER_ADVANCE", customer_payment_id: "c" }))).toBe("Customer advance");
  expect(kindOf(p({ direction: "OUTGOING", ref_type: "CUSTOMER_ADVANCE", customer_payment_id: "c" }))).toBe("Advance given back");
  expect(kindOf(p({ direction: "INCOMING", ref_type: "CUSTOMER_OPENING", customer_payment_id: "c" }))).toBe("Customer old balance");
  expect(kindOf(p({ ref_type: "SALE_REFUND" }))).toBe("Sale refund");
  expect(kindOf(p({ direction: "INCOMING", ref_type: "SALE", customer_payment_id: null }))).toBe("Sale");
});
