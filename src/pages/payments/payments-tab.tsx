import { useNavigate } from "react-router";
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Plus, Scale, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DataTable, type Column } from "@/components/shared/data-table";
import { KPICard } from "@/components/shared/kpi-card";
import { useAllRows } from "@/lib/api";
import { useUrlState } from "@/lib/use-url-state";
import { cn, formatDate, formatTk } from "@/lib/utils";
import type { Batch } from "@/pages/batches/types";
import type { Customer } from "@/pages/customers/types";
import type { Expense } from "@/pages/finance/types";
import type { Purchase } from "@/pages/purchases/types";
import type { Sale, BirdSale } from "@/pages/sales/types";
import type { Supplier } from "@/pages/suppliers/types";
import type { LookupRow } from "@/pages/settings/lookup-types";
import { KIND_LABEL, type Payment, type PaymentInstrument } from "@/pages/payments/types";
import { accountsOf, flowOf, groupPayments, kindOf, signOf, totals } from "@/pages/payments/movements";
import { recordPaymentPath } from "@/pages/payments/payment-path";

type Flow = "ALL" | "IN" | "OUT" | "MOVED";
const FLOW_LABEL: Record<Flow, string> = { ALL: "All money", IN: "Money in", OUT: "Money out", MOVED: "Transfers" };

export function PaymentsTab() {
  const navigate = useNavigate();
  const record = () => navigate(recordPaymentPath());
  const [flow, setFlow] = useUrlState<Flow>("flow", "ALL");
  const [account, setAccount] = useUrlState<string>("account", "ALL");

  const { data, isLoading, error: listError, refetch: refetchList } = useAllRows<Payment>("/payments");
  const { data: purchases } = useAllRows<Purchase>("/purchases");
  const { data: sales } = useAllRows<Sale>("/sales");
  const { data: birdSales } = useAllRows<BirdSale>("/bird-sales");
  const { data: expenses } = useAllRows<Expense>("/expenses");
  const { data: batches } = useAllRows<Batch>("/batches");
  const { data: instruments } = useAllRows<PaymentInstrument>("/payment-instruments");
  const { data: suppliers } = useAllRows<Supplier>("/suppliers");
  const { data: customers } = useAllRows<Customer>("/customers");
  const { data: categories } = useAllRows<LookupRow>("/expense-categories");

  const instrumentLabel = (id: string | null) => instruments?.results.find((i) => i.id === id)?.label ?? "—";
  const supplierName = (id: string | null | undefined) => suppliers?.results.find((s) => s.id === id)?.profile.name;
  const customerName = (id: string | null) => customers?.results.find((c) => c.id === id)?.profile.name ?? "Walk-in buyer";

  // Payment.ref_id is a polymorphic reference (see types.ts): who the money was with and which bill, from
  // whichever list has that record -- plus the bill's own page, which a row click opens.
  type Row = ReturnType<typeof groupPayments>[number];
  const describe = (p: Row): { party: string; what: string; href?: string } => {
    if (p.supplier_payment_id) {
      // A part on the old balance or an advance carries the supplier's id; one on a bill, the bill's.
      const own = p.parts.find((x) => x.ref_type !== "PURCHASE");
      const bill = purchases?.results.find((x) => x.id === p.ref_id);
      const id = own?.ref_id ?? bill?.supplier_id;
      const bills = p.parts.filter((x) => x.ref_type === "PURCHASE").length;
      return { party: supplierName(id) ?? "Supplier", what: bills > 1 ? `${bills} bills` : kindOf(p), href: id ? `/suppliers/${id}` : undefined };
    }
    if (p.customer_payment_id) {
      // One amount received from (or given back to) a customer: it opens the customer, whatever it was spread over.
      const id = p.customer_id;
      const bills = p.parts.filter((x) => x.ref_type === "SALE" || x.ref_type === "BIRD_SALE").length;
      return { party: id ? customerName(id) : "Customer", what: bills > 1 ? `${bills} bills` : kindOf(p), href: id ? `/customers/${id}` : undefined };
    }
    if (p.ref_type === "SALE_REFUND") {
      const sale = sales?.results.find((x) => x.id === p.ref_id);
      return { party: sale ? customerName(sale.customer_id) : "Buyer", what: sale ? `Sale · ${formatDate(sale.sale_date)}` : "Sale", href: `/sales/${p.ref_id}` };
    }
    if (p.ref_type === "PURCHASE") {
      const bill = purchases?.results.find((x) => x.id === p.ref_id);
      return {
        party: bill && !bill.supplier_id ? "No supplier named" : (supplierName(bill?.supplier_id) ?? "Supplier"),
        what: bill ? `${bill.invoice_no ? `Invoice ${bill.invoice_no}` : "No invoice"} · ${formatDate(bill.purchase_date)}` : "Purchase",
        href: `/purchases/${p.ref_id}`,
      };
    }
    if (p.ref_type === "SALE") {
      const sale = sales?.results.find((x) => x.id === p.ref_id);
      return { party: sale ? customerName(sale.customer_id) : "Buyer", what: sale ? `Sale · ${formatDate(sale.sale_date)}` : "Sale", href: `/sales/${p.ref_id}` };
    }
    if (p.ref_type === "BIRD_SALE") {
      const sale = birdSales?.results.find((x) => x.id === p.ref_id);
      const batch = sale && batches?.results.find((b) => b.id === sale.batch_id);
      return { party: sale ? customerName(sale.customer_id) : "Buyer", what: batch ? `Birds · ${batch.batch_code}` : "Bird sale", href: `/sales/birds/${p.ref_id}` };
    }
    if (p.ref_type === "EXPENSE") {
      const e = expenses?.results.find((x) => x.id === p.ref_id);
      const category = e && (categories?.results.find((c) => c.code === e.category)?.label ?? e.category);
      return { party: category ?? "Expense", what: e?.remarks || "Expense" };
    }
    // Owner money, other, transfers: no bill to name, so the note says what it was.
    return { party: KIND_LABEL[p.ref_type] ?? "Payment", what: p.note ?? "" };
  };

  const all = groupPayments(data?.results ?? []);
  const rows = all.filter(
    (p) => (flow === "ALL" || flowOf(p) === flow) && (account === "ALL" || p.from_instrument_id === account || p.to_instrument_id === account),
  );
  // A transfer only moves money between the farm's own accounts: neither in nor out.
  const { incoming, outgoing } = totals(rows);
  const filtered = flow !== "ALL" || account !== "ALL";

  const columns: Column<Row>[] = [
    { key: "date", header: "Date", render: (p) => formatDate(p.payment_date), sortValue: (p) => p.payment_date },
    {
      key: "kind",
      header: "Kind",
      render: (p) => {
        // Direction as an arrow, not a status colour: paying a bill isn't a warning.
        const f = flowOf(p);
        const Icon = f === "IN" ? ArrowDownLeft : f === "OUT" ? ArrowUpRight : ArrowLeftRight;
        return (
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <Icon className={cn("size-3.5 shrink-0", f === "IN" ? "text-success" : "text-muted-foreground")} aria-label={f === "IN" ? "Money in" : f === "OUT" ? "Money out" : "Transfer"} />
            {kindOf(p)}
          </span>
        );
      },
      sortValue: (p) => kindOf(p),
    },
    {
      key: "party",
      header: "With",
      render: (p) => {
        const d = describe(p);
        return (
          <span className="flex min-w-0 flex-col">
            <span className="truncate font-medium">{d.party}</span>
            {d.what && <span className="truncate text-xs text-muted-foreground">{d.what}</span>}
          </span>
        );
      },
      sortValue: (p) => describe(p).party,
    },
    { key: "account", header: "Account", render: (p) => accountsOf(p, instrumentLabel) },
    {
      key: "ref",
      header: "Ref / note",
      render: (p) => {
        // A payment with no bill already shows its note under "With".
        const onBill = !!p.supplier_payment_id || !!p.customer_payment_id || ["PURCHASE", "SALE", "BIRD_SALE", "EXPENSE", "SALE_REFUND"].includes(p.ref_type);
        const text = [p.transaction_ref, onBill ? p.note : null].filter(Boolean).join(" · ");
        return text ? (
          <span className="block max-w-[22ch] truncate text-muted-foreground" title={text}>
            {text}
          </span>
        ) : (
          <span className="text-muted-foreground">—</span>
        );
      },
    },
    {
      key: "amount",
      header: "Amount",
      numeric: true,
      render: (p) => {
        const f = flowOf(p);
        return (
          <span className={cn("font-medium tabular-nums", f === "IN" && "text-success")}>
            {signOf(p)}
            {formatTk(p.amount)}
          </span>
        );
      },
      sortValue: (p) => parseFloat(p.amount) * (flowOf(p) === "OUT" ? -1 : 1),
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <KPICard label="Money in" money={incoming} icon={ArrowDownLeft} hint={filtered ? "matching the filters" : "everything recorded"} isLoading={isLoading} isError={!!listError} />
        <KPICard label="Money out" money={outgoing} icon={ArrowUpRight} hint={filtered ? "matching the filters" : "everything recorded"} isLoading={isLoading} isError={!!listError} />
        <KPICard
          label="Net"
          money={incoming - outgoing}
          icon={Scale}
          tone={incoming - outgoing < 0 ? "warning" : undefined}
          hint="money in less money out; transfers don't count"
          isLoading={isLoading}
          isError={!!listError}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Select value={flow} onValueChange={(v) => setFlow((v as Flow) ?? "ALL")}>
            <SelectTrigger className="w-40" aria-label="Money in or out">
              <SelectValue>{(v: Flow) => FLOW_LABEL[v]}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(FLOW_LABEL) as Flow[]).map((f) => (
                <SelectItem key={f} value={f}>
                  {FLOW_LABEL[f]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={account} onValueChange={(v) => setAccount(v ?? "ALL")}>
            <SelectTrigger className="w-44" aria-label="Account">
              <SelectValue>{(v: string) => (v === "ALL" ? "All accounts" : instrumentLabel(v))}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All accounts</SelectItem>
              {(instruments?.results ?? []).map((i) => (
                <SelectItem key={i.id} value={i.id}>
                  {i.label}
                  {!i.is_active && " (inactive)"}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Button onClick={record}>
          <Plus />
          Record payment
        </Button>
      </div>

      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(p) => p.id}
        onRowClick={(p) => {
          const href = describe(p).href;
          if (href) navigate(href);
        }}
        isLoading={isLoading}
        error={listError}
        onRetry={refetchList}
        noun="payments"
        filtered={filtered}
        onClearFilters={() => {
          setFlow("ALL");
          setAccount("ALL");
        }}
        empty={{
          icon: Wallet,
          title: "No payments recorded yet",
          description: "Record money in or out: a bill, your own capital or draw, or a transfer between accounts.",
          action: { label: "Record payment", onClick: record },
        }}
      />
    </div>
  );
}
