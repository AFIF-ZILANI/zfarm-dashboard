import { useEffect, useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router";
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Bird,
  CircleCheck,
  ExternalLink,
  HandCoins,
  Landmark,
  Loader2,
  PiggyBank,
  Receipt,
  Search,
  ShoppingBag,
  ShoppingCart,
  type LucideIcon,
} from "lucide-react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert } from "@/components/ui/alert";
import { LoadError } from "@/components/shared/load-error";
import { StatusBadge } from "@/components/shared/status-badge";
import { FarmAccountSelect } from "@/components/shared/farm-account-select";
import { UnsavedChangesDialog } from "@/components/shared/unsaved-changes-dialog";
import { usePageTitle } from "@/components/layout/use-page-title";
import { NumericInput } from "@/components/utils/NumaricInput";
import { useAllRows, useGetData, usePostData } from "@/lib/api";
import { useClientKey } from "@/lib/use-client-key";
import { useUnsavedGuard } from "@/lib/use-unsaved-guard";
import { cn, formatDate, formatTk } from "@/lib/utils";
import { farmToday } from "@/lib/farm-day";
import { useOutstanding } from "@/pages/sales/use-outstanding";
import { paymentStatus, type BirdSale, type Sale } from "@/pages/sales/types";
import { SALE_KIND_LABEL } from "@/pages/sales/sale-kinds";
import type { Batch } from "@/pages/batches/types";
import type { Customer } from "@/pages/customers/types";
import type { Supplier } from "@/pages/suppliers/types";
import type { Purchase } from "@/pages/purchases/types";
import type { LookupRow } from "@/pages/settings/lookup-types";
import { moveWarning } from "@/pages/finance/profit-split-math";
import { settledElsewhere, type Expense, type ProfitSplitOverview } from "@/pages/finance/types";
import { birdSaleBill, expenseBill, matchesBill, openBills, purchaseBill, saleBill, type Bill } from "@/pages/payments/payment-bills";
import {
  KIND_LABEL,
  NO_BILL_KINDS,
  PAYMENT_REF_TYPES,
  type InstrumentBalance,
  type NoBillKind,
  type Payment,
  type PaymentInstrument,
  type PaymentKind,
  type PaymentRefType,
} from "@/pages/payments/types";

/** Money coming in has no account of ours to leave, so it names only where it landed. */
const INCOMING_KINDS: readonly PaymentKind[] = ["SALE", "BIRD_SALE", "OWNER_CAPITAL", "OTHER_IN"];
const isBill = (k: PaymentKind | undefined | null): k is PaymentRefType =>
  !!k && (PAYMENT_REF_TYPES as readonly string[]).includes(k);
const isKind = (k: string | null): k is PaymentKind =>
  !!k && ([...PAYMENT_REF_TYPES, ...NO_BILL_KINDS] as readonly string[]).includes(k);

/** What the page says about money with no bill behind it. */
const NO_BILL_HINT: Record<NoBillKind, string> = {
  OWNER_CAPITAL: "Your own money put into the farm. Not income: it doesn't change profit.",
  OWNER_DRAW: "Money taken out of the farm for yourself. Not a cost: it doesn't change profit.",
  OTHER_IN: "Money in that isn't a sale, a loan or your own capital.",
  OTHER_OUT: "Money out that isn't a bill, a loan installment or a draw.",
  TRANSFER: "Moved between two of the farm's own accounts. Neither money in nor out.",
  TAX_PAID: "Income tax or a regulatory fee, paid from the tax money held in the reserve. Not a cost of any batch.",
};

const NOUN: Record<PaymentRefType, string> = { SALE: "sale", BIRD_SALE: "bird sale", PURCHASE: "purchase", EXPENSE: "expense" };

/** The choices, money out first: paying bills is what this page is opened for most. */
const KIND_GROUPS: { title: string; kinds: { kind: PaymentKind; label: string; hint: string; icon: LucideIcon }[] }[] = [
  {
    title: "Money out",
    kinds: [
      { kind: "PURCHASE", label: "Purchase", hint: "Pay a supplier's bill", icon: ShoppingBag },
      { kind: "EXPENSE", label: "Expense", hint: "Pay a recorded expense", icon: Receipt },
      { kind: "OWNER_DRAW", label: "Owner draw", hint: "Take money out for yourself", icon: HandCoins },
      { kind: "TAX_PAID", label: "Tax paid", hint: "Income tax or a fee", icon: Landmark },
      { kind: "OTHER_OUT", label: "Other money out", hint: "Anything else paid out", icon: ArrowUpRight },
    ],
  },
  {
    title: "Money in",
    kinds: [
      { kind: "BIRD_SALE", label: "Bird sale", hint: "Money from a bird buyer", icon: Bird },
      { kind: "SALE", label: "Sale", hint: "Money for feed, litter, eggs…", icon: ShoppingCart },
      { kind: "OWNER_CAPITAL", label: "Owner capital", hint: "Your own money put in", icon: PiggyBank },
      { kind: "OTHER_IN", label: "Other money in", hint: "Anything else received", icon: ArrowDownLeft },
    ],
  },
  {
    title: "Between your accounts",
    kinds: [{ kind: "TRANSFER", label: "Transfer", hint: "Cash to bank, bank to bKash…", icon: ArrowLeftRight }],
  },
];

const schema = z
  .object({
    ref_type: z.enum([...PAYMENT_REF_TYPES, ...NO_BILL_KINDS], "Choose what this payment is"),
    ref_id: z.string(),
    amount: z.coerce.number("Enter the amount").positive("Enter an amount above ৳0"),
    payment_date: z.string().min(1, "Pick the date the money moved"),
    account_id: z.string().min(1, "Pick the farm account"),
    to_account_id: z.string(),
    transaction_ref: z.string().trim().optional(),
    note: z.string().trim().optional(),
  })
  .superRefine((v, ctx) => {
    const issue = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
    if (isBill(v.ref_type) && !v.ref_id) issue("ref_id", `Pick the ${NOUN[v.ref_type]} this pays`);
    if (v.payment_date > farmToday()) issue("payment_date", "The date can't be in the future");
    if (v.ref_type === "TRANSFER") {
      if (!v.to_account_id) issue("to_account_id", "Pick the account it went to");
      else if (v.to_account_id === v.account_id) issue("to_account_id", "Pick a different account from the one it left");
    }
    if ((v.ref_type === "OTHER_IN" || v.ref_type === "OTHER_OUT") && !v.note) issue("note", "Say what this money was for");
  });
type FormInput = z.input<typeof schema>;
type FormValues = z.output<typeof schema>;

const blank = (ref_type: PaymentKind | undefined, ref_id: string): FormInput => ({
  ref_type: ref_type as FormInput["ref_type"],
  ref_id,
  amount: "",
  payment_date: farmToday(),
  account_id: "",
  to_account_id: "",
  transaction_ref: "",
  note: "",
});

/** The open bills of one kind, with who they're with -- the one place that knows every bill's shape. */
function useBills(refType: PaymentRefType | undefined, keep: string | undefined) {
  const on = (...types: PaymentRefType[]) => ({ enabled: !!refType && types.includes(refType) });
  // Sales and bird sales carry their true paid and due on the row (net of returns and refunds); only the
  // purchase and expense rows still net their snapshot against the payments.
  const outstanding = useOutstanding(refType === "EXPENSE" ? "EXPENSE" : "PURCHASE", refType === "PURCHASE" || refType === "EXPENSE");
  const purchases = useAllRows<Purchase>("/purchases", on("PURCHASE"));
  const sales = useAllRows<Sale>("/sales", on("SALE"));
  const birdSales = useAllRows<BirdSale>("/bird-sales", on("BIRD_SALE"));
  const expenses = useAllRows<Expense>("/expenses", on("EXPENSE"));
  const suppliers = useAllRows<Supplier>("/suppliers", on("PURCHASE"));
  const customers = useAllRows<Customer>("/customers", on("SALE", "BIRD_SALE"));
  const batches = useAllRows<Batch>("/batches", on("BIRD_SALE", "EXPENSE"));
  const categories = useAllRows<LookupRow>("/expense-categories", on("EXPENSE"));

  const main = { PURCHASE: purchases, SALE: sales, BIRD_SALE: birdSales, EXPENSE: expenses }[refType ?? "PURCHASE"];
  const supplier = (id: string | null) => {
    const s = suppliers.data?.results.find((x) => x.id === id);
    return s && (s.company ? `${s.profile.name} (${s.company})` : s.profile.name);
  };
  const customer = (id: string | null) => customers.data?.results.find((c) => c.id === id)?.profile.name;
  const batch = (id: string | null) => batches.data?.results.find((b) => b.id === id)?.batch_code;
  const category = (code: string) => categories.data?.results.find((c) => c.code === code)?.label ?? code;
  const amounts = outstanding.trueAmounts;

  let bills: Bill[] = [];
  if (refType === "PURCHASE")
    bills = (purchases.data?.results ?? []).map((p) => purchaseBill(p, supplier(p.supplier_id), amounts(p.id, p.paid_amount, p.due_amount)));
  else if (refType === "SALE")
    bills = (sales.data?.results ?? []).map((s) => saleBill(s, customer(s.customer_id), SALE_KIND_LABEL[s.kind], { paid: s.paid, due: s.due }));
  else if (refType === "BIRD_SALE")
    bills = (birdSales.data?.results ?? []).map((s) =>
      birdSaleBill(s, customer(s.customer_id), batch(s.batch_id), { paid: s.paid, due: s.due }),
    );
  else if (refType === "EXPENSE")
    // Salaries and loan interest are settled by their payout or loan; the server refuses them here.
    bills = (expenses.data?.results ?? [])
      .filter((e) => !settledElsewhere(e.category))
      .map((e) =>
        expenseBill(e, category(e.category), batch(e.batch_id) ?? (e.purchase_id ? "Charge on a purchase" : undefined), amounts(e.id, "0", e.amount)),
      );

  return {
    bills: openBills(bills, keep),
    loading: !!refType && (main.isLoading || outstanding.isLoading),
    error: main.error ?? (outstanding.isError ? new Error("The amounts already paid didn't load.") : null),
    retry: () => {
      void main.refetch();
      void outstanding.refetch();
    },
  };
}

export function RecordPaymentPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const startKind = isKind(params.get("for")) ? (params.get("for") as PaymentKind) : undefined;
  const startId = params.get("id") ?? "";
  // Opened from a bill's own page or row: that bill, and nothing else.
  const locked = isBill(startKind) && !!startId;

  const {
    control,
    register,
    handleSubmit,
    setValue,
    setError,
    clearErrors,
    reset,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<FormInput, unknown, FormValues>({ resolver: zodResolver(schema), defaultValues: blank(startKind, startId) });
  // A new link (Pay on another row) reuses this page: start over from it.
  useEffect(() => reset(blank(startKind, startId)), [reset, startKind, startId]);

  const kind = useWatch({ control, name: "ref_type" }) as PaymentKind | undefined;
  const refType = isBill(kind) ? kind : undefined;
  const refId = useWatch({ control, name: "ref_id" });
  const accountId = useWatch({ control, name: "account_id" });
  const toAccountId = useWatch({ control, name: "to_account_id" });
  const amount = Number(useWatch({ control, name: "amount" })) || 0;
  const incoming = !!kind && INCOMING_KINDS.includes(kind);
  const transfer = kind === "TRANSFER";
  const [search, setSearch] = useState("");
  // The kind grid folds to one line once chosen, so the bills sit right under it.
  const [pickingKind, setPickingKind] = useState(!startKind);
  const [formError, setFormError] = useState<string | null>(null);

  const { bills, loading: billsLoading, error: billsError, retry: retryBills } = useBills(refType, locked ? startId : undefined);
  const selected = bills.find((b) => b.id === refId);
  const fullyPaid = !!selected && selected.due <= 0.005;
  const overpay = !!selected && amount > selected.due + 0.005;
  const thisPayment = selected ? Math.min(Math.max(0, amount), selected.due) : 0;
  const dueAfter = selected ? Math.max(0, selected.due - amount) : 0;
  const billDay = selected?.date.slice(0, 10);
  const shown = bills.filter((b) => matchesBill(b, search));

  const { data: history } = useAllRows<Payment>(`/payments?ref_type=${refType}&ref_id=${refId}`, { enabled: !!refType && !!refId });
  const { data: accounts } = useAllRows<PaymentInstrument>("/payment-instruments");
  const accountLabel = (id: string | null) => accounts?.results.find((a) => a.id === id)?.label ?? "—";
  // Money out: what the account holds, so a payment it can't cover is said before it's saved.
  const { data: balance } = useGetData<InstrumentBalance>(
    `/payment-instruments/${accountId}/balance`,
    ["payment-instruments", accountId, "balance"],
    { enabled: !!accountId && !!kind && !incoming },
  );
  const held = balance ? parseFloat(balance.balance) : undefined;
  const overdraws = held !== undefined && amount > 0 && held - amount < -0.005;
  const draw = kind === "OWNER_DRAW";
  const { data: split } = useGetData<ProfitSplitOverview>("/profit-splits", ["profit-splits"], { enabled: draw });
  const drawWarning = draw && split ? moveWarning(amount, parseFloat(split.spendable_cash)) : null;

  const title = locked && refType ? `Pay this ${NOUN[refType]}` : "Record payment";
  usePageTitle(title);
  const { blocker, allowLeave } = useUnsavedGuard(isDirty && !isSubmitting);
  // Back to wherever it was opened from; the Cash book if the page was opened directly.
  const goBack = () => (location.key !== "default" ? navigate(-1) : navigate("/finance/cash-book"));

  const chooseKind = (k: PaymentKind) => {
    setValue("ref_type", k as FormInput["ref_type"], { shouldDirty: true });
    setPickingKind(false);
    setValue("ref_id", "");
    setSearch("");
    setFormError(null);
    clearErrors();
  };

  const createPayment = usePostData<Payment, Record<string, unknown>>("/payments", ["payments"]);
  const clientKey = useClientKey();
  const onSubmit = (values: FormValues) => {
    setFormError(null);
    if (selected && values.amount > selected.due + 0.005) {
      setError("amount", { message: `Only ${formatTk(selected.due)} is still due` });
      return;
    }
    if (billDay && values.payment_date < billDay) {
      setError("payment_date", { message: `Can't be before the ${NOUN[refType!]} itself (${formatDate(billDay)})` });
      return;
    }
    const { account_id, to_account_id, ref_id, ...rest } = values;
    const payload = {
      ...rest,
      client_key: clientKey.key,
      ...(isBill(values.ref_type) && { ref_id }),
      ...(values.ref_type === "TRANSFER"
        ? { from_instrument_id: account_id, to_instrument_id: to_account_id }
        : INCOMING_KINDS.includes(values.ref_type)
          ? { to_instrument_id: account_id }
          : { from_instrument_id: account_id }),
      transaction_ref: values.transaction_ref || undefined,
      note: values.note || undefined,
    };
    return createPayment.mutate(payload, {
      onSuccess: () => {
        // A payment changes what the bill still owes, every summary that reads it, and the account it moved.
        for (const key of ["sales", "bird-sales", "purchases", "expenses", "analytics", "payment-instruments", "profit-splits", "suppliers", "customers"])
          void queryClient.invalidateQueries({ queryKey: [key] });
        const left = selected ? selected.due - values.amount : 0;
        toast.success(
          !isBill(values.ref_type)
            ? `${formatTk(values.amount)} recorded as ${KIND_LABEL[values.ref_type].toLowerCase()}`
            : left <= 0.005
              ? `${formatTk(values.amount)} recorded. The ${NOUN[values.ref_type]} is fully paid.`
              : `${formatTk(values.amount)} recorded. ${formatTk(left)} still due.`,
        );
        allowLeave();
        goBack();
      },
      onError: (error) => {
        // The server's reason goes on the field it's about; anything else above the button.
        const fields: [string, keyof FormInput][] = [
          ["amount", "amount"],
          ["payment_date", "payment_date"],
          ["note", "note"],
          ["transaction_ref", "transaction_ref"],
          ["ref_id", "ref_id"],
          ["from_instrument_id", "account_id"],
          ["to_instrument_id", transfer ? "to_account_id" : "account_id"],
        ];
        let placed = false;
        for (const [field, name] of fields) {
          const message = error.fieldError(field);
          if (message) {
            setError(name, { message });
            placed = true;
          }
        }
        if (!placed) setFormError(error.message);
      },
    });
  };

  const status = selected ? paymentStatus(String(selected.paid), String(selected.due)) : null;
  const payments = history?.results ?? [];
  const lockedMissing = locked && !billsLoading && !billsError && !selected;
  const showDetails = !!kind && (!refType || (!!selected && !fullyPaid));

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <div className="flex flex-col gap-1">
        <Button variant="ghost" size="sm" className="-ml-2 w-fit" onClick={goBack}>
          <ArrowLeft />
          Back
        </Button>
        <h2 className="text-xl font-semibold">{title}</h2>
        <p className="text-sm text-muted-foreground">
          {refType ? (incoming ? "Money received from the buyer." : "Money paid out by the farm.") : kind && !isBill(kind) ? NO_BILL_HINT[kind] : "Money in, money out, or moved between the farm's accounts."}
        </p>
      </div>

      <form className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]" onSubmit={handleSubmit(onSubmit)} noValidate>
        <div className="flex min-w-0 flex-col gap-6">
          {!locked && kind && !pickingKind && (
            <Card className="py-4">
              <CardContent className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-3">
                  {(() => {
                    const k = KIND_GROUPS.flatMap((g) => g.kinds).find((x) => x.kind === kind)!;
                    return (
                      <>
                        <span className="flex size-9 items-center justify-center rounded-lg bg-primary/10">
                          <k.icon className="size-4 text-primary" />
                        </span>
                        <span className="flex flex-col">
                          <span className="text-sm font-medium">{k.label}</span>
                          <span className="text-xs text-muted-foreground">{k.hint}</span>
                        </span>
                      </>
                    );
                  })()}
                </span>
                <Button type="button" variant="outline" size="sm" onClick={() => setPickingKind(true)}>
                  Change
                </Button>
              </CardContent>
            </Card>
          )}

          {!locked && (pickingKind || !kind) && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">What is this payment?</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-5">
                {KIND_GROUPS.map((group) => (
                  <div key={group.title} className="flex flex-col gap-2">
                    <span className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{group.title}</span>
                    <div role="radiogroup" aria-label={group.title} className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                      {group.kinds.map((k) => {
                        const on = kind === k.kind;
                        return (
                          <button
                            key={k.kind}
                            type="button"
                            role="radio"
                            aria-checked={on}
                            onClick={() => chooseKind(k.kind)}
                            className={cn(
                              "flex items-start gap-3 rounded-lg border p-3 text-left transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                              on ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:bg-muted/60",
                            )}
                          >
                            <k.icon className={cn("mt-0.5 size-4 shrink-0", on ? "text-primary" : "text-muted-foreground")} />
                            <span className="flex flex-col gap-0.5">
                              <span className="text-sm font-medium">{k.label}</span>
                              <span className="text-xs text-muted-foreground">{k.hint}</span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
                {errors.ref_type && <p className="text-xs text-destructive">{errors.ref_type.message}</p>}
              </CardContent>
            </Card>
          )}

          {refType && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">{locked ? `The ${NOUN[refType]}` : `Which ${NOUN[refType]}?`}</CardTitle>
                {!locked && (
                  <CardDescription>
                    Only ones with money still due, oldest first.
                    {refType === "PURCHASE" && (
                      <>
                        {" "}Paying one supplier for several bills at once? Use <span className="font-medium text-foreground">Pay supplier</span> on the supplier's page.
                      </>
                    )}
                  </CardDescription>
                )}
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                {billsError ? (
                  <LoadError compact what={`the ${NOUN[refType]}s`} error={billsError} onRetry={retryBills} />
                ) : billsLoading ? (
                  <div className="flex flex-col gap-2">
                    <Skeleton className="h-16 w-full" />
                    <Skeleton className="h-16 w-full" />
                  </div>
                ) : lockedMissing ? (
                  <Alert title={`Couldn't find this ${NOUN[refType]}`}>It may have been removed. Go back and open it again.</Alert>
                ) : selected ? (
                  <BillRow bill={selected} selected action={!locked && <Button type="button" variant="outline" size="sm" onClick={() => setValue("ref_id", "")}>Change</Button>} />
                ) : bills.length === 0 ? (
                  <div className="flex flex-col items-center gap-1 rounded-lg border border-dashed px-4 py-8 text-center">
                    <CircleCheck className="size-5 text-success" />
                    <span className="text-sm font-medium">Nothing left to pay</span>
                    <span className="text-xs text-muted-foreground">Every {NOUN[refType]} is fully paid.</span>
                  </div>
                ) : (
                  <>
                    <div className="relative">
                      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder={refType === "PURCHASE" ? "Search supplier, invoice, item or amount" : refType === "EXPENSE" ? "Search category, remarks or amount" : "Search buyer, batch or amount"}
                        className="h-10 pl-9"
                        aria-label={`Search ${NOUN[refType]}s`}
                      />
                    </div>
                    <div role="radiogroup" aria-label={`Open ${NOUN[refType]}s`} className="flex max-h-[26rem] flex-col gap-2 overflow-y-auto pr-1">
                      {shown.map((b) => (
                        <BillRow key={b.id} bill={b} onPick={() => { setValue("ref_id", b.id, { shouldDirty: true }); clearErrors("ref_id"); }} />
                      ))}
                      {shown.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">No {NOUN[refType]} matches “{search}”.</p>}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {shown.length === bills.length ? `${bills.length} open` : `${shown.length} of ${bills.length} open`}
                    </p>
                  </>
                )}
                {errors.ref_id && <p className="text-xs text-destructive">{errors.ref_id.message}</p>}
                {fullyPaid && (
                  <Alert tone="info" title={`This ${NOUN[refType]} is fully paid`}>
                    Nothing is left to record.
                  </Alert>
                )}
              </CardContent>
            </Card>
          )}

          {showDetails && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Payment details</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-5 sm:grid-cols-2">
                <div className="flex flex-col gap-2 sm:col-span-2">
                  <div className="flex items-center justify-between gap-3">
                    <Label htmlFor="amount">Amount</Label>
                    {selected && (
                      <Button type="button" variant="link" size="sm" className="h-auto p-0" onClick={() => setValue("amount", String(selected.due), { shouldValidate: true, shouldDirty: true })}>
                        Pay the full {formatTk(selected.due)}
                      </Button>
                    )}
                  </div>
                  <div className="relative">
                    <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-base text-muted-foreground">৳</span>
                    <NumericInput
                      id="amount"
                      allowDecimal
                      decimalPlaces={2}
                      placeholder="0"
                      className="h-11 pl-8 text-lg font-medium tabular-nums"
                      {...register("amount")}
                      aria-invalid={!!errors.amount || overpay}
                    />
                  </div>
                  {errors.amount ? (
                    <p className="text-xs text-destructive">{errors.amount.message}</p>
                  ) : overpay ? (
                    <p className="text-xs text-destructive">Only {formatTk(selected!.due)} is still due</p>
                  ) : selected && amount > 0 ? (
                    <p className="text-xs text-muted-foreground tabular-nums">
                      {dueAfter <= 0.005 ? `This settles the ${NOUN[refType!]} in full.` : `${formatTk(dueAfter)} will still be due.`}
                    </p>
                  ) : null}
                </div>

                <div className="flex flex-col gap-2">
                  <Label htmlFor="account_id">{transfer ? "From account" : incoming ? "Received into" : "Paid from"}</Label>
                  <Controller
                    control={control}
                    name="account_id"
                    render={({ field }) => <FarmAccountSelect id="account_id" value={field.value ?? ""} onChange={field.onChange} invalid={!!errors.account_id} />}
                  />
                  {errors.account_id ? (
                    <p className="text-xs text-destructive">{errors.account_id.message}</p>
                  ) : held !== undefined ? (
                    <p className={cn("text-xs tabular-nums", overdraws ? "text-warning" : "text-muted-foreground")}>
                      Balance {formatTk(held)}
                      {overdraws && ` → ${formatTk(held - amount)} after this`}
                    </p>
                  ) : null}
                </div>

                {transfer ? (
                  <div className="flex flex-col gap-2">
                    <Label htmlFor="to_account_id">To account</Label>
                    <Controller
                      control={control}
                      name="to_account_id"
                      render={({ field }) => <FarmAccountSelect id="to_account_id" value={field.value ?? ""} onChange={field.onChange} invalid={!!errors.to_account_id} />}
                    />
                    {errors.to_account_id && <p className="text-xs text-destructive">{errors.to_account_id.message}</p>}
                  </div>
                ) : (
                  <div className="flex flex-col gap-2">
                    <Label htmlFor="payment_date">Date</Label>
                    <Input id="payment_date" type="date" min={billDay} max={farmToday()} {...register("payment_date")} aria-invalid={!!errors.payment_date} />
                    {errors.payment_date && <p className="text-xs text-destructive">{errors.payment_date.message}</p>}
                  </div>
                )}

                {transfer && (
                  <div className="flex flex-col gap-2">
                    <Label htmlFor="payment_date">Date</Label>
                    <Input id="payment_date" type="date" max={farmToday()} {...register("payment_date")} aria-invalid={!!errors.payment_date} />
                    {errors.payment_date && <p className="text-xs text-destructive">{errors.payment_date.message}</p>}
                  </div>
                )}

                <div className="flex flex-col gap-2">
                  <Label htmlFor="transaction_ref">
                    Transaction ref <span className="font-normal text-muted-foreground">(optional)</span>
                  </Label>
                  <Input id="transaction_ref" placeholder="Cheque no., bKash TrxID…" {...register("transaction_ref")} aria-invalid={!!errors.transaction_ref} />
                  {errors.transaction_ref && <p className="text-xs text-destructive">{errors.transaction_ref.message}</p>}
                </div>

                <div className={cn("flex flex-col gap-2", !transfer && "sm:col-span-2")}>
                  <Label htmlFor="note">
                    {kind === "OTHER_IN" || kind === "OTHER_OUT" ? "What was it for" : <>Note <span className="font-normal text-muted-foreground">(optional)</span></>}
                  </Label>
                  <Input id="note" placeholder={kind === "OTHER_OUT" ? "e.g. Generator repair" : kind === "OTHER_IN" ? "e.g. Sold empty sacks" : ""} {...register("note")} aria-invalid={!!errors.note} />
                  {errors.note && <p className="text-xs text-destructive">{errors.note.message}</p>}
                </div>

                {drawWarning && (
                  <Alert tone="warning" className="sm:col-span-2">
                    {drawWarning}
                  </Alert>
                )}
              </CardContent>
            </Card>
          )}
        </div>

        <aside className="flex flex-col gap-4 lg:sticky lg:top-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Summary</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-4 text-sm">
              {selected && status ? (
                <>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-medium break-words">{selected.party}</div>
                      <div className="text-xs text-muted-foreground">
                        {selected.title} · {formatDate(selected.date)}
                      </div>
                    </div>
                    <StatusBadge tone={status.tone} label={status.label} />
                  </div>
                  <dl className="flex flex-col gap-2 tabular-nums">
                    <SummaryRow label="Bill total" value={formatTk(selected.total)} />
                    <SummaryRow label="Paid before" value={formatTk(selected.paid)} />
                    <SummaryRow label="Due now" value={formatTk(selected.due)} strong />
                  </dl>
                  {selected.total > 0 && (
                    <div className="flex flex-col gap-1.5">
                      <div
                        className="flex h-2 overflow-hidden rounded-full bg-muted"
                        role="progressbar"
                        aria-label="Share paid, including this payment"
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={Math.round(((selected.paid + thisPayment) / selected.total) * 100)}
                      >
                        <div className="h-full bg-primary transition-[width] duration-300 motion-reduce:transition-none" style={{ width: `${(selected.paid / selected.total) * 100}%` }} />
                        <div className="h-full bg-success transition-[width] duration-300 motion-reduce:transition-none" style={{ width: `${(thisPayment / selected.total) * 100}%` }} />
                      </div>
                      <div className="flex justify-between text-xs text-muted-foreground tabular-nums">
                        <span>{thisPayment > 0 ? `+ ${formatTk(thisPayment)} now` : "Paid so far"}</span>
                        <span>{Math.round(((selected.paid + thisPayment) / selected.total) * 100)}% paid</span>
                      </div>
                    </div>
                  )}
                  {payments.length > 0 && (
                    <div className="flex flex-col gap-1.5 border-t pt-3">
                      <span className="text-xs font-medium text-muted-foreground">Earlier payments</span>
                      <ul className="flex flex-col gap-1.5">
                        {payments.map((p) => (
                          <li key={p.id} className="flex items-baseline justify-between gap-3 text-xs">
                            <span className="min-w-0 truncate text-muted-foreground" title={[accountLabel(p.from_instrument_id ?? p.to_instrument_id), p.transaction_ref, p.note].filter(Boolean).join(" · ")}>
                              {formatDate(p.payment_date)} · {accountLabel(p.from_instrument_id ?? p.to_instrument_id)}
                            </span>
                            <span className="font-medium tabular-nums">{formatTk(p.amount)}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {selected.href && (
                    <Link to={selected.href} target="_blank" rel="noreferrer" className="inline-flex w-fit items-center gap-1 text-xs font-medium text-primary underline-offset-4 hover:underline">
                      Open the {NOUN[refType!]} <ExternalLink className="size-3" />
                    </Link>
                  )}
                </>
              ) : kind && !isBill(kind) ? (
                <p className="text-muted-foreground">{NO_BILL_HINT[kind]}</p>
              ) : (
                <p className="text-muted-foreground">{!kind ? "Choose what this payment is." : `Pick the ${NOUN[refType!]} it pays.`}</p>
              )}

              {showDetails && amount > 0 && (
                <div className="flex flex-col gap-1 rounded-lg bg-muted/50 px-3 py-2.5">
                  <span className="text-xs text-muted-foreground">{transfer ? "Moving" : incoming ? "Receiving" : "Paying"}</span>
                  <span className="text-xl font-semibold tabular-nums">{formatTk(amount)}</span>
                  {accountId && (
                    <span className="text-xs text-muted-foreground">
                      {transfer ? `${accountLabel(accountId)} → ${toAccountId ? accountLabel(toAccountId) : "…"}` : `${incoming ? "into" : "from"} ${accountLabel(accountId)}`}
                    </span>
                  )}
                </div>
              )}

              {formError && <Alert title="Couldn't record the payment">{formError}</Alert>}

              <div className="flex flex-col gap-2">
                {!fullyPaid && (
                  <Button type="submit" size="lg" disabled={isSubmitting || !showDetails || overpay}>
                    {isSubmitting && <Loader2 className="animate-spin" />}
                    {amount > 0 ? `Record ${formatTk(amount)}` : "Record payment"}
                  </Button>
                )}
                <Button type="button" variant="ghost" onClick={goBack}>
                  {fullyPaid ? "Back" : "Cancel"}
                </Button>
              </div>
            </CardContent>
          </Card>
        </aside>
      </form>
      <UnsavedChangesDialog blocker={blocker} />
    </div>
  );
}

function SummaryRow({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={cn(strong ? "text-base font-semibold" : "font-medium")}>{value}</dd>
    </div>
  );
}

/** One bill in the list: who and which on the left, what's due on the right. */
function BillRow({ bill, selected, onPick, action }: { bill: Bill; selected?: boolean; onPick?: () => void; action?: ReactNode }) {
  const body = (
    <>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-sm font-medium break-words">{bill.party}</span>
        <span className="text-xs text-muted-foreground">
          {bill.title} · {formatDate(bill.date)}
        </span>
        <span className="truncate text-xs text-muted-foreground" title={bill.detail}>
          {bill.detail}
        </span>
      </span>
      <span className="flex shrink-0 flex-col items-end gap-0.5 tabular-nums">
        <span className="text-sm font-semibold">{formatTk(bill.due)}</span>
        <span className="text-xs text-muted-foreground">{bill.paid > 0 ? `due of ${formatTk(bill.total)}` : "due"}</span>
      </span>
    </>
  );
  if (!onPick)
    return (
      <div className={cn("flex items-start gap-4 rounded-lg border p-3", selected && "bg-muted/30")}>
        {body}
        {action}
      </div>
    );
  return (
    <button
      type="button"
      role="radio"
      aria-checked={false}
      onClick={onPick}
      className="flex items-start gap-4 rounded-lg border p-3 text-left transition-colors outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      {body}
    </button>
  );
}
