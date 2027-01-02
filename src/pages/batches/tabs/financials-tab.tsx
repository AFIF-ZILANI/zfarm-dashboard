import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { ArrowUpRight, Bird, Coins, Receipt } from "lucide-react";
import { CartesianGrid, Line, LineChart, ReferenceLine, Tooltip, XAxis, YAxis } from "recharts";
import type { TooltipValueType } from "recharts";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { DataTable, type Column } from "@/components/shared/data-table";
import { LoadError } from "@/components/shared/load-error";
import { SectionHeader } from "@/components/shared/section-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { useAllRows, useGetData } from "@/lib/api";
import { cn, formatDate, formatTk, humanizeEnum } from "@/lib/utils";
import { chartAxisProps, chartGridProps, chartTooltipContentStyle, SINGLE_SERIES_STROKE } from "@/pages/analytics/chart-theme";
import { ChartCard } from "@/pages/batches/tabs/chart-card";
import type { Batch } from "@/pages/batches/types";
import type { Customer } from "@/pages/customers/types";
import { costPerPlaced, maybe, saleForecast, SECTION_LABEL, SECTION_ORDER, signed } from "@/pages/finance/batch-statement";
import { StatementDetail, StatementKpis } from "@/pages/finance/statement-view";
import type { BatchPnl, BatchStatement, Expense } from "@/pages/finance/types";
import { paymentStatus, type BirdSale } from "@/pages/sales/types";

/** What the birds left are worth, at a price the admin can change. */
function ForecastCard({ s, startPrice }: { s: BatchStatement; startPrice: number | null }) {
  const [typed, setTyped] = useState<string | null>(null);
  const text = typed ?? (startPrice === null ? "" : String(Math.round(startPrice)));
  const price = Math.max(Number(text) || 0, 0);
  const f = saleForecast(s, price);
  const weighed = s.snapshot.weighings.at(-1)?.day;

  return (
    <Card>
      <CardHeader>
        <CardTitle>If you sold the rest today</CardTitle>
        <CardDescription>
          {f
            ? `${s.birds.live.toLocaleString()} birds, about ${Math.round(f.live_kg).toLocaleString()} kg at the day ${weighed} weighing`
            : "Shows after the first weighing past day 1."}
        </CardDescription>
      </CardHeader>
      {f && (
        <CardContent className="flex flex-col gap-5">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Price needed to break even</p>
              <p className="mt-1 text-[32px] leading-none font-semibold tabular-nums">
                {f.break_even === 0 ? "Covered" : formatTk(Math.ceil(f.break_even))}
                {f.break_even > 0 && <span className="ml-1 text-sm font-normal text-muted-foreground">per kg</span>}
              </p>
            </div>
            <div className="flex w-36 flex-col gap-1.5">
              <Label htmlFor="forecast-price">Price per kg (৳)</Label>
              <Input id="forecast-price" type="number" inputMode="decimal" min={0} value={text} onChange={(e) => setTyped(e.target.value)} />
            </div>
          </div>
          <dl className="divide-y divide-border border-t text-sm tabular-nums">
            {price > 0 ? (
              <>
                <ForecastLine label={`Sale at ${formatTk(price)} per kg`} value={formatTk(Math.round(f.sale))} />
                <ForecastLine
                  label={f.profit < 0 ? "Batch would end with a loss of" : "Batch would end with a profit of"}
                  value={formatTk(Math.abs(Math.round(f.profit)))}
                  tone={f.profit < 0 ? "critical" : "success"}
                />
                <ForecastLine label="Per bird sold" value={signed(Math.round(f.profit_per_bird * 10) / 10)} />
              </>
            ) : (
              <p className="py-3 text-muted-foreground">Enter a price to see where the batch would end.</p>
            )}
          </dl>
          <p className="text-xs text-muted-foreground">
            An estimate from costs so far. Feed until the sale and equipment depreciation, added when the batch closes, will lower it.
          </p>
        </CardContent>
      )}
    </Card>
  );
}

function ForecastLine({ label, value, tone }: { label: string; value: string; tone?: "critical" | "success" }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2.5">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={cn("font-semibold", tone === "critical" && "text-critical", tone === "success" && "text-success")}>{value}</dd>
    </div>
  );
}

type CompareRow = { key: string; label: string; strong?: boolean; values: Record<string, string> };

/** This batch beside the latest finished ones, per chick placed. */
function CompareTable({ current, all }: { current: BatchStatement; all: BatchStatement[] }) {
  // The list comes newest first.
  const finished = all.filter((s) => s.batch.id !== current.batch.id && s.batch.status !== "RUNNING").slice(0, 3);
  if (finished.length === 0) return null;
  const batches = [current, ...finished];
  const per = new Map(batches.map((s) => [s.batch.id, costPerPlaced(s)]));
  const row = (key: string, label: string, get: (s: BatchStatement) => string, strong?: boolean): CompareRow => ({
    key,
    label,
    strong,
    values: Object.fromEntries(batches.map((s) => [s.batch.id, get(s)])),
  });
  const cost = (key: keyof NonNullable<ReturnType<typeof costPerPlaced>>) => (s: BatchStatement) => {
    const c = per.get(s.batch.id);
    return c && c[key] > 0 ? formatTk(c[key]) : "—";
  };
  const rows: CompareRow[] = [
    ...SECTION_ORDER.map((sec) => row(sec, SECTION_LABEL[sec], cost(sec))),
    row("SHARED", "Share of farm-wide costs", cost("SHARED")),
    row("TOTAL", "Total cost per chick placed", cost("TOTAL"), true),
    row("KG", "Cost per kg", (s) => maybe(s.per_unit.cost_per_kg)),
    row("PRICE", "Average selling price per kg", (s) => maybe(s.per_unit.avg_price_per_kg)),
    row("DIED", "Birds died", (s) => `${(s.birds.mortality_rate * 100).toFixed(1)}%`),
  ];
  const columns: Column<CompareRow>[] = [
    { key: "label", header: "Per chick placed", render: (r) => <span className={cn(r.strong && "font-semibold")}>{r.label}</span>, exportValue: (r) => r.label },
    ...batches.map((s, i): Column<CompareRow> => ({
      key: s.batch.id,
      header: i === 0 ? `${s.batch.batch_code} (this batch)` : s.batch.batch_code,
      render: (r) => <span className={cn(r.strong && "font-semibold")}>{r.values[s.batch.id]}</span>,
      numeric: true,
      exportValue: (r) => r.values[s.batch.id],
    })),
  ];
  return (
    <div className="flex flex-col gap-3">
      <SectionHeader title="Against finished batches" description="What each chick placed cost, so batches of any size compare" />
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(r) => r.key}
        exportable
        exportName={`${current.batch.batch_code}-cost-comparison`}
        empty={{ icon: Coins, title: "Nothing to compare yet" }}
        footer={`${current.batch.status === "RUNNING" ? "This batch is still running, so its costs will grow. " : ""}A batch with missing feed records looks cheaper than it was.`}
      />
    </div>
  );
}

function BirdSales({ batch }: { batch: Batch }) {
  const navigate = useNavigate();
  const { data, isLoading, error, refetch } = useAllRows<BirdSale>(`/bird-sales?batch_id=${batch.id}`);
  const { data: customers } = useAllRows<Customer>("/customers");
  const customer = (id: string | null) => customers?.results.find((c) => c.id === id)?.profile.name ?? "—";
  const num = (v: string) => parseFloat(v);
  const columns: Column<BirdSale>[] = [
    { key: "date", header: "Date", render: (s) => formatDate(s.sale_date), sortValue: (s) => s.sale_date, exportValue: (s) => formatDate(s.sale_date) },
    { key: "customer", header: "Customer", render: (s) => customer(s.customer_id), sortValue: (s) => customer(s.customer_id) },
    { key: "birds", header: "Birds", render: (s) => s.birds_count.toLocaleString(), numeric: true, sortValue: (s) => s.birds_count },
    { key: "kg", header: "Kg", render: (s) => num(s.net_weight).toLocaleString(), numeric: true, sortValue: (s) => num(s.net_weight) },
    { key: "price", header: "Price per kg", render: (s) => formatTk(s.price_per_kg), numeric: true, sortValue: (s) => num(s.price_per_kg) },
    { key: "amount", header: "Amount", render: (s) => formatTk(s.total_amount), numeric: true, sortValue: (s) => num(s.total_amount) },
    {
      key: "payment",
      header: "Payment",
      render: (s) => {
        const p = paymentStatus(s.paid, s.due);
        return <StatusBadge tone={p.tone} label={num(s.due) > 0 ? `${formatTk(s.due)} due` : p.label} />;
      },
      sortValue: (s) => num(s.due),
      exportValue: (s) => s.due,
    },
  ];
  return (
    <div className="flex flex-col gap-3">
      <SectionHeader title="Bird sales" description="Every sale from this batch. Click one to open it." />
      <DataTable
        columns={columns}
        rows={(data?.results ?? []).slice().sort((a, b) => b.sale_date.localeCompare(a.sale_date))}
        rowKey={(s) => s.id}
        isLoading={isLoading}
        error={error}
        onRetry={refetch}
        noun="bird sales"
        onRowClick={(s) => navigate(`/sales/birds/${s.id}`)}
        exportable
        exportName={`${batch.batch_code}-bird-sales`}
        empty={{ icon: Bird, title: "No birds sold from this batch yet" }}
      />
    </div>
  );
}

function DirectExpenses({ batch }: { batch: Batch }) {
  const { data, isLoading, error, refetch } = useAllRows<Expense>(`/expenses?batch_id=${batch.id}&cost_type=DIRECT`);
  const { data: categories } = useAllRows<{ id: string; code: string; label: string }>("/expense-categories?active=true");
  const category = (code: string) => categories?.results.find((c) => c.code === code)?.label ?? humanizeEnum(code);
  const columns: Column<Expense>[] = [
    { key: "date", header: "Date", render: (e) => formatDate(e.date), sortValue: (e) => e.date, exportValue: (e) => formatDate(e.date) },
    { key: "category", header: "Category", render: (e) => category(e.category), sortValue: (e) => category(e.category) },
    {
      key: "remarks",
      header: "Remarks",
      render: (e) => (
        <span className="block max-w-[40ch] truncate text-muted-foreground" title={e.remarks ?? undefined}>
          {e.remarks || "—"}
        </span>
      ),
      exportValue: (e) => e.remarks,
    },
    { key: "amount", header: "Amount", render: (e) => formatTk(e.amount), numeric: true, sortValue: (e) => parseFloat(e.amount) },
  ];
  return (
    <div className="flex flex-col gap-3">
      <SectionHeader title="Direct expenses" description="Labour and other bills booked to this batch alone" />
      <DataTable
        columns={columns}
        rows={(data?.results ?? []).slice().sort((a, b) => b.date.localeCompare(a.date))}
        rowKey={(e) => e.id}
        isLoading={isLoading}
        error={error}
        onRetry={refetch}
        noun="expenses"
        exportable
        exportName={`${batch.batch_code}-direct-expenses`}
        empty={{ icon: Receipt, title: "No expenses booked to this batch" }}
      />
    </div>
  );
}

/** The batch's money: the same statement as Finance, what the birds left would bring, and every sale and bill. */
export function FinancialsTab({ batch }: { batch: Batch }) {
  const { data: pnl, isLoading, error, refetch } = useGetData<BatchPnl>(`/analytics/batches/${batch.id}/pnl`, ["analytics", "pnl", batch.id]);
  // Same query as Finance → Batch P&L. Only the comparison and a starting price need it, so it never holds up the page.
  const { data: all } = useGetData<BatchStatement[]>("/analytics/batches-pnl", ["analytics", "batches-pnl"]);

  if (isLoading)
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-72 w-full" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  if (error || !pnl) return <LoadError what="this batch's financials" error={error} onRetry={refetch} />;

  const s = pnl.statement;
  const running = batch.status === "RUNNING";
  const ownPrice = s.per_unit.avg_price_per_kg;
  const startPrice = ownPrice ?? all?.find((x) => x.per_unit.avg_price_per_kg !== null)?.per_unit.avg_price_per_kg ?? null;
  const points = s.snapshot.weighings.flatMap((w) =>
    w.day === null || w.day === 1 || w.cost_per_kg === null ? [] : [{ label: `Day ${w.day}`, cost_per_kg: Math.round(w.cost_per_kg), cost: w.cost, kg: w.weight_kg }],
  );
  const showForecast = running && s.birds.live > 0;

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-4">
        <SectionHeader title="Financials" description="What this batch earned, what it cost, and where it stands">
          <Button variant="outline" size="sm" nativeButton={false} render={<Link to={`/finance/pnl?batch=${batch.id}`} />}>
            Open in Finance
            <ArrowUpRight />
          </Button>
        </SectionHeader>
        {running && (
          <Alert tone="info" title="Still running: these are the figures so far">
            Stock counts as a cost when it is used. Equipment depreciation is added when the batch closes.
          </Alert>
        )}
        <StatementKpis s={s} />
      </div>

      <div className={cn("grid items-start gap-4", showForecast && "lg:grid-cols-2")}>
        {showForecast && <ForecastCard key={batch.id} s={s} startPrice={startPrice} />}
        <ChartCard
          title="Cost of each kg as the batch grew"
          description={ownPrice === null ? "All costs so far for each kg of live weight, at each weighing" : "All costs so far for each kg, at each weighing. Dashed: average price sold at."}
          empty={points.length > 0 ? null : "Shows after the first weighing past day 1."}
        >
          <LineChart data={points} margin={{ top: 16, right: 16 }}>
            <CartesianGrid {...chartGridProps} />
            <XAxis dataKey="label" {...chartAxisProps} />
            <YAxis {...chartAxisProps} tickFormatter={(v: number) => `৳${v}`} />
            <Tooltip
              contentStyle={chartTooltipContentStyle}
              formatter={(v: TooltipValueType | undefined, _name, entry) => {
                const p = entry.payload as (typeof points)[number];
                return [`${formatTk(Number(v))} (${formatTk(p.cost)} ÷ ${Math.round(p.kg).toLocaleString()} kg)`, "Cost per kg"];
              }}
            />
            {ownPrice !== null && (
              <ReferenceLine
                y={ownPrice}
                ifOverflow="extendDomain"
                stroke="var(--color-muted-foreground)"
                strokeDasharray="5 4"
                label={{ value: `Sold at ৳${Math.round(ownPrice)}`, position: "insideBottomLeft", fontSize: 12, fill: "var(--color-muted-foreground)" }}
              />
            )}
            <Line dataKey="cost_per_kg" stroke={SINGLE_SERIES_STROKE} strokeWidth={2} isAnimationActive={false} dot={{ r: 4, fill: SINGLE_SERIES_STROKE, stroke: "var(--color-card)", strokeWidth: 2 }} />
          </LineChart>
        </ChartCard>
      </div>

      <StatementDetail s={s} />
      {all && <CompareTable current={s} all={all} />}
      <BirdSales batch={batch} />
      <DirectExpenses batch={batch} />
    </div>
  );
}
