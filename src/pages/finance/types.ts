import type { Fund, Payment, SplitMove } from "@/pages/payments/types";
export const COST_TYPES = ["DIRECT", "SHARED_PERIOD", "SHARED_CAPITAL"] as const;
export type CostType = (typeof COST_TYPES)[number];
/** Every cost type an expense can carry: STOCK is a purchase's charge, only created through its purchase. */
export const EXPENSE_COST_TYPES = [...COST_TYPES, "STOCK"] as const;
export type ExpenseCostType = (typeof EXPENSE_COST_TYPES)[number];

export type Expense = {
  id: string;
  batch_id: string | null;
  category: string;
  cost_type: ExpenseCostType;
  purchase_id?: string | null;
  amount: string;
  date: string;
  remarks: string | null;
  recorded_by_id: string;
  created_at: string;
};

export type AssetDepreciation = {
  id: string;
  asset_id: string;
  amount: string;
  /** null = idle cost (days no batch used it). */
  batch_id: string | null;
  /** Day-equivalents this row covers (a farm-wide day shared by n batches counts 1/n). */
  days: string;
  batch?: { id: string; batch_code: string } | null;
  computed_at: string;
  asset: {
    id: string;
    name: string;
    purchase_cost: string;
    purchase_date: string;
    useful_life_months: number;
    status: string;
  };
};

export type FinancialDashboard = {
  month: string;
  revenue: string;
  expenses: string;
  gross_profit: string;
  outstanding_payables: string;
  outstanding_receivables: string;
  cash_position: string;
  cash_by_instrument: { instrument_id: string; label: string; balance: string; fund: Fund }[];
};

export type FinanceAsset = {
  id: string;
  name: string;
};

export type BatchPnl = {
  batch_id: string;
  revenue: string;
  purchase_cost: string;
  consumption_cost: string;
  direct_expenses: string;
  depreciation_share: string;
  shared_period_expenses_unallocated: string;
  profit: string;
  statement: BatchStatement;
};

/** GET /analytics/finance/summary -- one period's figures. Costs count what was used (batch P&L rules). */
export type CostLine = {
  kind: "CHICKS" | "STOCK" | "EXPENSE" | "DEPRECIATION" | "STOCK_LOSS" | "STOCK_SOLD";
  code: string;
  label: string;
  amount: number;
};
export type FinancePeriod = {
  from: string;
  to: string;
  revenue: number;
  costs: number;
  net_profit: number;
  margin: number | null;
  /** balances at the end of the period */
  cash: number;
  receivables: number;
  payables: number;
  /** what is still owed on loans: their totals (principal + interest) less installments paid */
  loans_owed: number;
  /** paid to suppliers ahead of their goods, not used yet; never netted off payables */
  supplier_advances: number;
  /** `cash` by fund; only operating cash is the farm's to spend */
  operating_cash: number;
  reinvest_cash: number;
  reserve_cash: number;
  cost_breakdown: CostLine[];
};
export type FinanceSummary = { current: FinancePeriod; previous: FinancePeriod };

/** GET /analytics/finance/monthly */
export type FinanceMonth = {
  month: string;
  revenue: number;
  costs: number;
  profit: number;
  cash_in: number;
  cash_out: number;
  cash_end: number;
};

/** GET /analytics/finance/owed */
export type OwedSide = {
  total: number;
  buckets: { d0_30: number; d31_60: number; d60_plus: number };
  count: number;
  top: { id: string; name: string; due: number; oldest: string; records: number }[];
};
export type FinanceOwed = { receivables: OwedSide; payables: OwedSide };

/** One weighing's figures (server lib/batch-snapshot): weighed on day 8 = feed and cost of days 1-7 against
 * the birds alive that morning × their bird-weighted average weight, plus kg sold before. day null = the
 * final figures once every bird has gone: all feed and cost ÷ all kg sold. */
export type Snapshot = {
  day: number | null;
  avg_weight_g: number | null;
  birds: number;
  weight_kg: number;
  /** FCR's denominator: live weight less the chicks' placement weight. */
  gain_kg: number | null;
  feed_kg: number | null;
  fcr: number | null;
  cost: number;
  cost_per_kg: number | null;
};

export type HouseSnapshot = {
  house_id: string;
  day: number;
  avg_weight_g: number;
  birds: number;
  weight_kg: number;
  gain_kg: number | null;
  feed_kg: number | null;
  fcr: number | null;
  /** The day this house's gain, feed and FCR count from: 1, or where a bird move restarted it. */
  since_day: number;
  /** Birds moved in from another house since this house's previous weighing. */
  moved_in: number;
};

/** GET /analytics/batches/:id/pnl -> .statement, and each row of GET /analytics/batches-pnl. */
export type StatementSection = "CHICKS" | "FEED" | "HEALTH" | "SUPPLIES" | "DIRECT" | "DEPRECIATION";
export type BatchStatement = {
  batch: {
    id: string;
    batch_code: string;
    breed: string;
    status: "RUNNING" | "CLOSED" | "SOLD";
    starting_date: string;
    actual_end_date: string | null;
    expected_selling_date: string;
    age_days: number;
  };
  revenue: { gross: number; discounts: number; other_sales: number; net: number };
  cost_lines: { section: StatementSection; label: string; amount: number }[];
  costs: number;
  /** What the stock sold on other sales cost. Already taken off `contribution` and `net_profit`, but not in `costs` or `cost_lines`. */
  other_sales_cost: number;
  /** what the batch earned before its share of farm-wide costs */
  contribution: number;
  shared_costs: { total: number; by_category: { label: string; amount: number }[] };
  net_profit: number;
  margin: number | null;
  birds: { placed: number; died: number; sold: number; live: number; mortality_rate: number };
  /** feed: all of it so far; null when some has no kg conversion. */
  kg: { sold: number; feed: number | null };
  per_unit: {
    cost_per_bird: number | null;
    cost_per_kg: number | null;
    profit_per_bird: number | null;
    avg_price_per_kg: number | null;
    fcr: number | null;
  };
  /** FCR, cost per kg and weight at each weighing (oldest first), and the batch's current figures. */
  /** houses: each house's figures at its own weighings. Birds moved between houses take their share of feed
   *  and placement weight with them, so a house's FCR runs from Day 1 and the houses add up to the batch.
   *  Missing from a server older than this field. */
  snapshot: { weighings: Snapshot[]; current: Snapshot | null; houses?: HouseSnapshot[] };
  money: { received: number; due: number };
};

/** GET /analytics/shared-costs -- farm-wide costs per month and their split by bird-days. */
export type SharedMonth = {
  month: string;
  total: number;
  allocated: number;
  overhead: number;
  bird_days: number;
  batches: { batch_id: string; batch_code: string; bird_days: number; share: number }[];
  expenses: { id: string; date: string; category: string; label: string; amount: number; remarks: string | null }[];
};

/** GET /expenses/summary -- the whole filtered set, not one page. */
export type ExpenseSummary = {
  count: number;
  total: number;
  direct: number;
  shared: number;
  capital: number;
  /** Purchase charges -- money out, but costed through stock (landed cost), not as an expense. */
  stock: number;
  paid: number;
  unpaid: number;
  by_category: { code: string; label: string; amount: number }[];
};

// ── loans ──────────────────────────────────────────────────────────────────────
export const LOAN_PURPOSES = ["BATCH", "FARM", "LOSS", "OLD_DEBT"] as const;
export type LoanPurpose = (typeof LOAN_PURPOSES)[number];
export const LOAN_TERMS = ["EMI", "FLAT", "NONE"] as const;
export type LoanTerms = (typeof LOAN_TERMS)[number];
export const LOAN_FREQUENCIES = ["MONTHLY", "WEEKLY", "ONE_OFF"] as const;
export type LoanFrequency = (typeof LOAN_FREQUENCIES)[number];

export const LOAN_PURPOSE_LABEL: Record<LoanPurpose, string> = {
  BATCH: "Run a batch",
  FARM: "Farm build-out",
  LOSS: "Cover a loss",
  OLD_DEBT: "Old debt",
};
export const LOAN_TERMS_LABEL: Record<LoanTerms, string> = {
  EMI: "Bank EMI",
  FLAT: "Flat total",
  NONE: "No interest",
};

/** GET /loans row: the loan plus where it stands. Money fields are decimal strings. */
export type Loan = {
  id: string;
  lender: string;
  purpose: LoanPurpose;
  batch_id: string | null;
  batch: { batch_code: string } | null;
  principal: string;
  terms: LoanTerms;
  annual_rate: string | null;
  total_payable: string;
  installment_amount: string;
  installment_count: number;
  frequency: LoanFrequency;
  first_due_on: string;
  received_on: string;
  note: string | null;
  created_at: string;
  paid: string;
  left: string;
  interest_total: string;
  interest_booked: string;
  next_due_on: string | null;
};

/** Wage and fee expenses, paid by their payroll payout. */
export const PAYROLL_CATEGORIES = ["SALARY", "FESTIVAL_BONUS", "SALARY_TRANSFER_FEE"];
/** Booked and paid by its loan (Loans tab), never entered by hand. */
export const LOAN_INTEREST = "LOAN_INTEREST";
/** Written when an asset is disposed before it's paid off: a farm cost, never a bill. */
export const EQUIPMENT_WRITE_OFF = "EQUIPMENT_WRITE_OFF";
/** Expenses some other payment settles (or none, for a write-off): never owed, never offered for payment. */
export const settledElsewhere = (category: string) =>
  PAYROLL_CATEGORIES.includes(category) || category === LOAN_INTEREST || category === EQUIPMENT_WRITE_OFF;
/** Categories the system books itself: kept out of every "pick a category" list. */
export const bookedBySystem = (category: string) => category === LOAN_INTEREST || category === EQUIPMENT_WRITE_OFF;

// ── profit split ───────────────────────────────────────────────────────────────
/** GET /profit-splits. Money fields are decimal strings. */
export type ProfitSplitOverview = {
  reinvest: { set_aside: string; moved: string; to_move: string; balance: string };
  /** to_move below zero: the reserve still has to give that back to Operating for a loss. */
  reserve: { set_aside: string; covered: string; moved: string; to_move: string; balance: string; tax_held: string; available: string };
  owner: { set_aside: string; drawn: string; to_draw: string };
  carried_loss: string;
  principal_waiting: string;
  accounts: { id: string; fund: Fund; label: string }[];
  defaults: { split_reinvest: number; split_reserve: number; split_owner: number; split_tax: number };
  spendable_cash: string;
  not_in_batches: { since: string | null; shared_no_birds: string; written_off: string; capital: string; total: string };
  waiting: SplitWaiting[];
  done: SplitDone[];
  moves: (Payment & { split_move: SplitMove })[];
};
export type SplitWaiting = { batch_id: string; batch_code: string; ended_on: string | null; net_profit: string; can_decide: boolean; can_skip: boolean; waits_for: string | null };
/** One batch's decision, for its own page. */
export type BatchSplit = Pick<SplitDone, "kind" | "net_profit" | "loss_covered" | "approved_at">;
export type SplitDone = {
  id: string;
  batch_id: string;
  batch_code: string;
  ended_on: string | null;
  kind: "PROFIT" | "LOSS" | "SKIPPED";
  net_profit: string;
  profit_now: string;
  recovered: string;
  reinvest: string;
  reserve: string;
  owner: string;
  tax: string;
  principal_taken: string;
  loss_covered: string;
  reason: string | null;
  approved_by: string;
  approved_at: string;
  can_undo: boolean;
};
