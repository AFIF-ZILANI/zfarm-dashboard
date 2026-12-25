import type { DiscountType } from "@/pages/purchases/types";

export const BIRD_GRADES = ["HIGH", "LOW", "CULL"] as const;
export type BirdGrade = (typeof BIRD_GRADES)[number];

/** One kind per regular sale: QR bottles (scanned out on the phone), bought stock, or farm-made. */
export type SaleKind = "CODED" | "STOCK" | "FARM_MADE";

export type SaleItemLine = {
  id: string;
  sale_id: string;
  item_id: string;
  quantity: string;
  /** how much of the quantity has come back in returns; what is left to return is quantity less this */
  returned_quantity: string;
  /** null on QR lines: quantity is a count of bottles, each with its own size */
  unit: string | null;
  unit_price: string;
  discount_type: DiscountType | null;
  discount_value: string | null;
  /** net of this line's own discount */
  total_price: string;
  /** What the stock on this line cost. null = unknown (never bought), shown as a dash, never as 0. A QR line grows as bottles are scanned. */
  cost_total: string | null;
  item: { id: string; name: string; category: string; unit: string };
  /** detail only: saved without a price ("price later"); unit_price and total_price are 0 until it is priced */
  price_pending?: boolean;
};

export type Sale = {
  id: string;
  kind: SaleKind;
  /** bought stock only: the warehouse it left from */
  warehouse_id: string | null;
  customer_id: string | null;
  sale_date: string;
  /** on the whole sale, after each line's own */
  discount_type: DiscountType | null;
  discount_value: string | null;
  total: string;
  /** what returns have credited to the sale so far; total less this is what it is now worth */
  returned_total: string;
  /** A cancelled sale takes no more returns or payments. */
  status: "ACTIVE" | "CANCELLED";
  cancel_reason: string | null;
  cancelled_at: string | null;
  /** what it was saved with; payments recorded since are not in it -- use paid/due */
  paid_amount: string;
  due_amount: string;
  /** true figures: saved paid + payments, saved due - payments, due also less what returns credited */
  paid: string;
  due: string;
  recorded_by_id: string;
  created_at: string;
  items: SaleItemLine[];
  // Sale's `include` is `customer: true` — the flat Customers row, no nested
  // Profile (same gotcha as Purchase.supplier). Look names up separately.
  customer: { id: string; company: string | null } | null;
  /** QR sales only (list): bottles the sale needs and how many are scanned out so far */
  scan?: { needed: number; scanned: number } | null;
  /** Saved with lines still to price: total is the priced lines only, and money taken is the customer's advance. */
  price_pending: boolean;
};

/** A bottle scanned out on a QR sale. size is in its item's unit. */
export type SoldBottle = {
  id: string;
  line_id: string;
  size: string;
  unit: string;
  lot_date: string;
  sold_by: string | null;
  sold_at: string;
};

/** Money moved on a sale: INCOMING = received, OUTGOING = given back on a return. account is the farm's own. */
export type SalePayment = {
  id: string;
  date: string;
  amount: string;
  direction: "INCOMING" | "OUTGOING";
  account: string | null;
  transaction_ref: string | null;
  note: string | null;
  /** The give-back leg of a return kept as the customer's advance: the cash never left, so it isn't shown as money out. */
  kept_as_advance: boolean;
};

/** One return on a sale. A cancel is a return of everything left, flagged `cancel`. */
export type SaleReturnRecord = {
  id: string;
  date: string;
  reason: string;
  credit: string;
  refund: string;
  to_advance: string;
  cancel: boolean;
  items: { sale_item_id: string; quantity: string; credit: string }[];
};

/** GET /sales/:id */
export type SaleDetail = Omit<Sale, "items"> & {
  items: (SaleItemLine & { scanned: number })[];
  bottles: SoldBottle[];
  warehouse: { id: string; name: string } | null;
  payments: SalePayment[];
  returns: SaleReturnRecord[];
};

export type BirdSale = {
  id: string;
  batch_id: string;
  /** where the birds were caught, and how many from each -- one row unless the load came from several houses */
  houses: { house_id: string; birds_count: number }[];
  customer_id: string | null;
  sale_date: string;
  grade: BirdGrade;
  male_count: number | null;
  female_count: number | null;
  birds_count: number;
  dholta_in_g: string;
  /** crates; a decimal string, fractional when the last crate wasn't rounded */
  total_katha: string;
  avg_wt_per_katha_kg: string | null;
  total_weight: string;
  net_weight: string;
  avg_weight_g: string | null;
  price_per_kg: string;
  total_amount: string;
  discount_amount: string;
  /** what it was saved with; payments recorded since are not in it -- use paid/due */
  paid_amount: string;
  due_amount: string;
  /** true figures: saved paid + payments, saved due - payments */
  paid: string;
  due: string;
  recorded_by_id: string;
  created_at: string;
  // getAll/getById return the flat BirdSale row — no batch/house/customer
  // relations included (houses are ids only). Look names up separately, same pattern as Purchases.
};

export type PaymentStatusInfo = { tone: "success" | "warning" | "neutral"; label: string };

/** Paid/Partial/Unpaid is computed client-side from paid/due, never stored --
 * both Sale and BirdSale are append-only records with no status enum of their own. */
export function paymentStatus(paid: string, due: string): PaymentStatusInfo {
  const dueNum = parseFloat(due);
  const paidNum = parseFloat(paid);
  if (dueNum <= 0) return { tone: "success", label: "Paid" };
  if (paidNum > 0) return { tone: "warning", label: "Partial" };
  // Nothing paid is at least as urgent as part paid, so it never reads calmer (grey) than Partial (amber).
  return { tone: "warning", label: "Unpaid" };
}

/** Whole-set totals from GET /sales/summary -- the KPI row can't sum these
 * client-side, the list endpoint's limit is capped at 100. */
export type SalesSummary = { count: number; total_revenue: string; total_due: string };

/** GET /sales/summary. gross_profit = revenue of the fully costed sales less cost_known; cost_unknown_count sales are left out of it. */
export type RegularSalesSummary = SalesSummary & { cost_known: string; gross_profit: string; cost_unknown_count: number };

/** GET /bird-sales/summary. total_birds is here for the same reason. */
export type BirdSalesSummary = SalesSummary & { total_birds: number };
