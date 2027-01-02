import { useRef, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router";
import { ArrowUpRight, Coins, Printer } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { TooltipValueType } from "recharts";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DataTable, type Column } from "@/components/shared/data-table";
import { EmptyState } from "@/components/shared/empty-state";
import { LoadError } from "@/components/shared/load-error";
import { StatusBadge } from "@/components/shared/status-badge";
import { useGetData } from "@/lib/api";
import { printSheet } from "@/lib/print";
import { cn, formatDate, formatTk, humanizeEnum, formatTkCompact } from "@/lib/utils";
import { CHART_HEIGHT, chartAxisProps, chartGridProps, chartTooltipContentStyle, OTHER_COLOR, SINGLE_SERIES_STROKE } from "@/pages/analytics/chart-theme";
import { maybe, noSalesYet, pct, profitPerBird, signed, totalCost } from "@/pages/finance/batch-statement";
import { StatementDetail, StatementKpis } from "@/pages/finance/statement-view";
import type { BatchStatement } from "@/pages/finance/types";

const STATUS_TONE = { RUNNING: "info", SOLD: "success", CLOSED: "neutral" } as const;

export function BatchPnlTab() {
  const [params, setParams] = useSearchParams();
  const top = useRef<HTMLDivElement>(null);
  const { data, isLoading, error, refetch } = useGetData<BatchStatement[]>("/analytics/batches-pnl", ["analytics", "batches-pnl"]);
  const statements = data ?? [];
  // A stale ?batch= link (deleted batch) falls back like no link at all, instead of showing nothing.
  // Default: the most recent batch with sales -- a running one with none has little to say yet.
  const selected =
    statements.find((s) => s.batch.id === params.get("batch")) ?? statements.find((s) => s.revenue.net > 0) ?? statements[0];
  const select = (id: string, scroll = false) => {
    setParams(
      (p) => {
        p.set("batch", id);
        return p;
      },
      { replace: true }
    );
    if (scroll) top.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  if (isLoading) return <PnlSkeleton />;
  if (error) return <LoadError what="batch profit and loss" error={error} onRetry={refetch} />;
  if (!selected) {
    return (
      <EmptyState
        icon={Coins}
        title="No batches yet"
        description="A batch's profit and loss shows here from the day it starts."
      />
    );
  }

  return (
    <div ref={top} className="flex scroll-mt-20 flex-col gap-8">
      <Statement s={selected} statements={statements} onSelect={(id) => select(id)} />

      {statements.length > 1 && (
        <CompareBatches statements={statements} selectedId={selected.batch.id} onSelect={(id) => select(id, true)} />
      )}
    </div>
  );
}

type CompareFilter = "all" | "finished" | "running";
const isRunning = (s: BatchStatement) => s.batch.status === "RUNNING";

/** Every batch side by side. Best finished figure per column in green; running batches' figures are muted
 * because they're only "so far" and can't be judged against finished ones. */
function CompareBatches({
  statements,
  selectedId,
  onSelect,
}: {
  statements: BatchStatement[];
  selectedId: string;
  onSelect: (id: string) => void;
}) {
  const [filter, setFilter] = useState<CompareFilter>("all");
  const runningCount = statements.filter(isRunning).length;
  const mixed = runningCount > 0 && runningCount < statements.length;
  const shown = statements.filter((s) => filter === "all" || (filter === "running") === isRunning(s));
  const finished = shown.filter((s) => !isRunning(s));

  // Only crown a best when there are at least two finished batches to choose between.
  const bestOf = (get: (s: BatchStatement) => number | null, dir: 1 | -1) => {
    const vals = finished.map(get).filter((v): v is number => v !== null);
    if (finished.length < 2 || vals.length === 0) return undefined;
    return dir === 1 ? Math.max(...vals) : Math.min(...vals);
  };
  const best = {
    mortality: bestOf((s) => s.birds.mortality_rate, -1),
    margin: bestOf((s) => s.margin, 1),
    perBird: bestOf(profitPerBird, 1),
    perKg: bestOf((s) => s.per_unit.cost_per_kg, -1),
    fcr: bestOf((s) => s.per_unit.fcr, -1),
  };
  const anyBest = Object.values(best).some((v) => v !== undefined);

  /** A figure in a metric column: muted while running, green when it's the best finished one. */
  const metric = (s: BatchStatement, value: number | null, bestValue: number | undefined, text: ReactNode) =>
    isRunning(s) ? (
      <span className="text-muted-foreground" title="So far: the batch is still running">
        {text}
      </span>
    ) : value !== null && value === bestValue ? (
      <span className="font-semibold text-success" title="Best of the finished batches">
        {text}
        <span className="sr-only"> (best)</span>
      </span>
    ) : (
      text
    );

  const columns: Column<BatchStatement>[] = [
    {
      key: "batch",
      header: "Batch",
      render: (s) => (
        <span className="flex flex-col gap-0.5">
          <span className="flex items-center gap-2">
            <span className="font-medium">{s.batch.batch_code}</span>
            <StatusBadge tone={STATUS_TONE[s.batch.status]} label={humanizeEnum(s.batch.status)} />
          </span>
          <span className="text-xs text-muted-foreground">
            {formatDate(s.batch.starting_date)} · {s.batch.age_days} days
          </span>
        </span>
      ),
      sortValue: (s) => s.batch.starting_date,
      exportValue: (s) => `${s.batch.batch_code} (${humanizeEnum(s.batch.status)})`,
    },
    {
      key: "birds",
      header: "Birds sold",
      render: (s) => (
        <span className="flex flex-col">
          <span>{s.birds.sold.toLocaleString()}</span>
          <span className="text-xs text-muted-foreground">of {s.birds.placed.toLocaleString()}</span>
        </span>
      ),
      numeric: true,
      sortValue: (s) => s.birds.sold,
      exportValue: (s) => s.birds.sold,
    },
    {
      key: "mortality",
      header: "Mortality",
      render: (s) => metric(s, s.birds.mortality_rate, best.mortality, pct(s.birds.mortality_rate)),
      numeric: true,
      sortValue: (s) => s.birds.mortality_rate,
      exportValue: (s) => pct(s.birds.mortality_rate),
    },
    { key: "revenue", header: "Revenue", render: (s) => formatTk(s.revenue.net), numeric: true, sortValue: (s) => s.revenue.net },
    { key: "cost", header: "Total cost", render: (s) => formatTk(totalCost(s)), numeric: true, sortValue: totalCost },
    {
      key: "profit",
      header: "Net profit",
      render: (s) =>
        noSalesYet(s) ? (
          <span className="text-muted-foreground">No sales yet</span>
        ) : (
          <span className="flex flex-col">
            <span className={cn("font-medium", s.net_profit < 0 && "text-critical", isRunning(s) && "text-muted-foreground")}>
              {signed(s.net_profit)}
            </span>
            <span className="text-xs text-muted-foreground">
              {s.margin === null ? "—" : metric(s, s.margin, best.margin, `${pct(s.margin)} margin`)}
            </span>
          </span>
        ),
      numeric: true,
      sortValue: (s) => s.net_profit,
      exportValue: (s) => s.net_profit,
    },
    {
      key: "per_bird",
      header: "Profit / bird",
      render: (s) => metric(s, profitPerBird(s), best.perBird, maybe(profitPerBird(s))),
      numeric: true,
      sortValue: (s) => profitPerBird(s) ?? -Infinity,
      exportValue: (s) => profitPerBird(s),
    },
    {
      key: "per_kg",
      header: "Cost / kg",
      render: (s) => metric(s, s.per_unit.cost_per_kg, best.perKg, maybe(s.per_unit.cost_per_kg)),
      numeric: true,
      sortValue: (s) => s.per_unit.cost_per_kg ?? Infinity,
      exportValue: (s) => s.per_unit.cost_per_kg,
    },
    {
      key: "fcr",
      header: "FCR",
      render: (s) => metric(s, s.per_unit.fcr, best.fcr, s.per_unit.fcr === null ? "—" : s.per_unit.fcr.toFixed(2)),
      numeric: true,
      sortValue: (s) => s.per_unit.fcr ?? Infinity,
      exportValue: (s) => s.per_unit.fcr,
    },
  ];

  const sum = (get: (s: BatchStatement) => number) => finished.reduce((a, s) => a + get(s), 0);
  const totals = {
    revenue: sum((s) => s.revenue.net),
    cost: sum(totalCost),
    net: sum((s) => s.net_profit),
    sold: sum((s) => s.birds.sold),
  };

  const perBird = shown.filter((s) => profitPerBird(s) !== null);
  const perKg = shown.filter((s) => s.per_unit.cost_per_kg !== null);
  const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "es"}`;

  return (
    <section className="flex flex-col gap-4" aria-labelledby="compare-batches">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="compare-batches" className="text-base font-semibold">
            Compare batches
          </h2>
          <p className="text-sm text-muted-foreground">
            Net profit includes each batch&apos;s share of farm-wide costs. Click a row to open its statement.
          </p>
        </div>
        {mixed && (
          <Tabs value={filter} onValueChange={(v) => setFilter(v as CompareFilter)}>
            <TabsList>
              <TabsTrigger value="all">All {statements.length}</TabsTrigger>
              <TabsTrigger value="finished">Finished {statements.length - runningCount}</TabsTrigger>
              <TabsTrigger value="running">Running {runningCount}</TabsTrigger>
            </TabsList>
          </Tabs>
        )}
      </div>

      {finished.length > 0 && (
        <dl className="grid grid-cols-2 gap-x-6 gap-y-3 rounded-xl bg-muted/40 px-4 py-3 text-sm ring-1 ring-foreground/5 sm:grid-cols-3 lg:grid-cols-5">
          <Total label="Finished" value={count(finished.length, "batch")} />
          <Total label="Revenue" value={formatTk(totals.revenue)} />
          <Total label="Total cost" value={formatTk(totals.cost)} />
          <Total
            label="Net profit"
            value={signed(totals.net)}
            note={totals.revenue > 0 ? `${pct(totals.net / totals.revenue)} margin` : undefined}
            critical={totals.net < 0}
          />
          <Total label="Avg profit / bird" value={totals.sold > 0 ? signed(totals.net / totals.sold) : "—"} critical={totals.net < 0} />
        </dl>
      )}

      <DataTable
        columns={columns}
        rows={shown}
        rowKey={(s) => s.batch.id}
        activeRowKey={selectedId}
        noun="batches"
        exportName="batch-pnl"
        onRowClick={(s) => onSelect(s.batch.id)}
        footer={
          anyBest || runningCount > 0
            ? [anyBest && "Green marks the best finished batch in each column.", runningCount > 0 && filter !== "finished" && "Running batches' figures are so far, so they're greyed out and never marked best."]
                .filter(Boolean)
                .join(" ")
            : undefined
        }
        empty={{ icon: Coins, title: "No batches here" }}
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <CompareChart
          title="Profit per bird sold"
          description="Net profit ÷ birds sold, for sold and closed batches"
          rows={perBird.map((s) => ({ id: s.batch.id, label: s.batch.batch_code, value: profitPerBird(s)! }))}
          selectedId={selectedId}
          onSelect={onSelect}
        />
        <CompareChart
          title="Cost per kg produced"
          description="Cost ÷ live weight at the latest weighing; ÷ kg sold once sold"
          rows={perKg.map((s) => ({ id: s.batch.id, label: s.batch.batch_code, value: s.per_unit.cost_per_kg! }))}
          selectedId={selectedId}
          onSelect={onSelect}
        />
      </div>
    </section>
  );
}

function Total({ label, value, note, critical }: { label: string; value: string; note?: string; critical?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={cn("truncate font-semibold tabular-nums", critical && "text-critical")}>
        {value}
        {note && <span className="ml-1.5 text-xs font-normal text-muted-foreground">{note}</span>}
      </dd>
    </div>
  );
}

function PnlSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-busy aria-label="Loading batch profit and loss">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-7 w-56" />
        <Skeleton className="h-4 w-80" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-28" />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Skeleton className="h-[28rem]" />
        <Skeleton className="h-[28rem]" />
      </div>
    </div>
  );
}

/** One measure across batches, one colour; the batch on screen is the darker bar. Click a bar to open it. */
function CompareChart({
  title,
  description,
  rows,
  selectedId,
  onSelect,
}: {
  title: string;
  description: string;
  rows: { id: string; label: string; value: number }[];
  selectedId: string;
  onSelect: (id: string) => void;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">Shows once a batch is sold.</p>
        ) : (
          <ResponsiveContainer width="100%" height={Math.max(CHART_HEIGHT / 1.5, rows.length * 40 + 30)}>
            <BarChart data={rows} layout="vertical" margin={{ left: 4, right: 64 }}>
              <CartesianGrid {...chartGridProps} vertical horizontal={false} />
              <XAxis type="number" tickFormatter={formatTkCompact} {...chartAxisProps} />
              <YAxis type="category" dataKey="label" width={110} {...chartAxisProps} />
              <Tooltip
                cursor={{ fill: "var(--color-muted)", opacity: 0.5 }}
                contentStyle={chartTooltipContentStyle}
                formatter={(v: TooltipValueType | undefined) => [formatTk(typeof v === "number" ? v : Number(v)), title]}
              />
              <Bar
                dataKey="value"
                radius={4}
                maxBarSize={18}
                className="cursor-pointer"
                onClick={(d: { id?: string }) => d.id && onSelect(d.id)}
                label={{ position: "right", fontSize: 12, fill: "var(--color-muted-foreground)", formatter: (v: unknown) => formatTk(Number(v)) }}
              >
                {rows.map((r) => (
                  <Cell key={r.id} fill={r.id === selectedId ? SINGLE_SERIES_STROKE : OTHER_COLOR} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        )}
      </CardContent>
    </Card>
  );
}

/** One batch's statement: which batch, its headline figures, then the full profit and loss. */
function Statement({ s, statements, onSelect }: { s: BatchStatement; statements: BatchStatement[]; onSelect: (id: string) => void }) {
  const sheet = useRef<HTMLDivElement>(null);
  const running = s.batch.status === "RUNNING";

  return (
    <div ref={sheet} className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            {statements.length > 1 ? (
              <Select value={s.batch.id} onValueChange={(v) => v && onSelect(String(v))}>
                <SelectTrigger
                  aria-label="Batch"
                  className="h-auto gap-1.5 border-0 bg-transparent px-0 py-0 text-xl font-semibold shadow-none hover:text-primary focus-visible:ring-2 dark:bg-transparent print:[&_svg]:hidden"
                >
                  <SelectValue>{() => s.batch.batch_code}</SelectValue>
                </SelectTrigger>
                <SelectContent align="start" alignItemWithTrigger={false} className="w-64">
                  {statements.map((x) => (
                    <SelectItem key={x.batch.id} value={x.batch.id} className="py-1.5">
                      <span className="font-medium">{x.batch.batch_code}</span>
                      <span className="ml-auto text-xs text-muted-foreground">{humanizeEnum(x.batch.status)}</span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <h2 className="text-xl font-semibold">{s.batch.batch_code}</h2>
            )}
            <StatusBadge tone={STATUS_TONE[s.batch.status]} label={humanizeEnum(s.batch.status)} />
          </div>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {humanizeEnum(s.batch.breed)} · started {formatDate(s.batch.starting_date)}
            {s.batch.actual_end_date ? ` · ended ${formatDate(s.batch.actual_end_date)}` : ""} · {s.batch.age_days} days
          </p>
        </div>
        <div className="flex items-center gap-2 print:hidden">
          <Button variant="outline" size="sm" onClick={() => sheet.current && printSheet(sheet.current)}>
            <Printer />
            Print
          </Button>
          <Button variant="outline" size="sm" nativeButton={false} render={<Link to={`/batches/${s.batch.id}`} />}>
            Open batch
            <ArrowUpRight />
          </Button>
        </div>
      </div>

      {running && (
        <Alert tone="info" title="Still running: these are the figures so far">
          Costs count as stock is used. Profit per bird appears once the batch is sold.
        </Alert>
      )}

      <StatementKpis s={s} />
      <StatementDetail s={s} />
    </div>
  );
}
