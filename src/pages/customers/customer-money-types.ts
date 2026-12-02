/** Money fields are decimal strings. `owed` > 0: the customer owes the farm; `advance` > 0: the farm holds their money. */
export type CustomerBalance = { customer_id: string; opening_left: string; sales_due: string; owed: string; advance: string };

export type CustomerDues = {
  opening_left: string;
  advance: string;
  /** Something left to pay, oldest first, sales and bird sales together. */
  bills: { id: string; ref_type: "SALE" | "BIRD_SALE"; sale_date: string; total: string; due: string }[];
};

export type CustomerStatementLine = {
  id: string;
  /** RETURN takes what a sale return credited off the balance; SALE_REFUND is the money a return gave back. Both are about a sale (ref_id). */
  kind: "OPENING" | "SALE" | "BIRD_SALE" | "PAYMENT" | "RETURN" | "SALE_REFUND" | "ADVANCE_REFUND";
  date: string;
  label: string;
  /** What it adds to the balance (old balance, sale, advance given back), or null for a payment. */
  adds: string | null;
  paid: string | null;
  balance: string;
  /** The sale or bird sale the line is about, or null. */
  ref_type: "SALE" | "BIRD_SALE" | null;
  ref_id: string | null;
  /** Set on what Receive payment or Give back advance recorded: these can be removed. */
  customer_payment_id: string | null;
  account: string | null;
  transaction_ref: string | null;
  note: string | null;
  settled: { label: string; amount: string }[];
};
export type CustomerStatement = { brought_forward: string; lines: CustomerStatementLine[]; closing: string; sold: string; received: string };

export const saleName = (refType: "SALE" | "BIRD_SALE") => (refType === "SALE" ? "Sale" : "Bird sale");

/** What the customer owes now: the old balance left plus every sale still due. */
export const owedOf = (dues: CustomerDues) =>
  Math.round((parseFloat(dues.opening_left) + dues.bills.reduce((s, b) => s + parseFloat(b.due), 0)) * 100) / 100;

/** The server calls it "Old balance" on both sides; for a customer it reads "Owed before FMS". */
export const customerWords = (label: string) => (label === "Old balance" ? "Owed before FMS" : label);
