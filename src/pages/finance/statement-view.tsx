import { Fragment } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { KPICard } from "@/components/shared/kpi-card";
import { cn, formatTk } from "@/lib/utils";
import { snapshotNote } from "@/pages/analytics/farm-kpis";
import { maybe, noSalesYet, pct, profitPerBird, SECTION_LABEL, SECTION_ORDER, signed, totalCost } from "@/pages/finance/batch-statement";
import type { BatchStatement } from "@/pages/finance/types";

/** The four headline figures of a batch's statement. */
export function StatementKpis({ s }: { s: BatchStatement }) {
  const running = s.batch.status === "RUNNING";
  const snap = s.snapshot.current;
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {noSalesYet(s) ? (
        <KPICard label="Spent so far" money={totalCost(s)} hint="No sales yet" />
      ) : (
        <KPICard
          label={running ? "Net profit so far" : "Net profit"}
          money={s.net_profit}
          tone={s.net_profit < 0 ? "critical" : undefined}
          hint={s.margin === null ? "No sales yet" : `${pct(s.margin)} margin`}
        />
      )}
      <KPICard
        label="Profit per bird"
        money={profitPerBird(s)}
        tone={(profitPerBird(s) ?? 0) < 0 ? "critical" : undefined}
        hint={running ? "Shown once the batch is sold" : `over ${s.birds.sold.toLocaleString()} birds sold`}
      />
      <KPICard
        label="Cost per kg"
        money={s.per_unit.cost_per_kg}
        hint={
          snap === null
            ? "Shows after a weighing past Day 1"
            : s.per_unit.avg_price_per_kg === null
              ? snapshotNote(snap.day)
              : `sold at ${formatTk(s.per_unit.avg_price_per_kg)} / kg`
        }
      />
      <KPICard
        label="FCR"
        value={s.per_unit.fcr === null ? "—" : s.per_unit.fcr.toFixed(2)}
        hint={
          snap === null
            ? "Shows after a weighing past Day 1"
            : s.per_unit.fcr === null || snap.feed_kg === null || snap.gain_kg === null
              ? "Some feed has no kg conversion"
              : `${snap.feed_kg.toLocaleString()} kg feed ÷ ${snap.gain_kg.toLocaleString()} kg gained`
        }
      />
    </div>
  );
}

/** The statement, top to bottom, adding up line by line -- with each line's share of revenue. */
export function StatementDetail({ s }: { s: BatchStatement }) {
  const running = s.batch.status === "RUNNING";
  const ofRevenue = (v: number) => (s.revenue.net > 0 ? `${((v / s.revenue.net) * 100).toFixed(1)}%` : "");
  const sections = SECTION_ORDER.map((sec) => {
    const lines = s.cost_lines.filter((l) => l.section === sec);
    return { sec, lines, total: lines.reduce((a, l) => a + l.amount, 0) };
  }).filter((x) => x.lines.length > 0);
  const spend = [
    ...sections.map((x) => ({ label: SECTION_LABEL[x.sec], amount: x.total })),
    { label: "Cost of stock sold", amount: s.other_sales_cost },
    { label: "Farm-wide share", amount: s.shared_costs.total },
  ]
    .filter((x) => x.amount > 0)
    .sort((a, b) => b.amount - a.amount);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <Card>
        <CardHeader>
          <CardTitle>Profit and loss</CardTitle>
          <CardDescription>Stock is costed when used, at its average purchase price.</CardDescription>
        </CardHeader>
        <CardContent>
          <table className="w-full text-sm tabular-nums">
            <thead>
              <tr className="border-b text-xs text-muted-foreground">
                <th className="pb-2 text-left font-medium">
                  <span className="sr-only">Line</span>
                </th>
                <th className="pb-2 text-right font-medium">Amount</th>
                <th className="w-16 pb-2 sm:w-24 text-right font-medium">Of revenue</th>
              </tr>
            </thead>
            <tbody>
              <GroupLabel>Revenue</GroupLabel>
              <Row label="Bird sales" amount={s.revenue.gross} />
              {s.revenue.discounts > 0 && <Row label="Discounts given" amount={-s.revenue.discounts} muted />}
              {s.revenue.other_sales > 0 && <Row label="Other sales (litter etc.)" amount={s.revenue.other_sales} />}
              <Row label="Net revenue" amount={s.revenue.net} share={s.revenue.net > 0 ? "100%" : ""} subtotal />

              <GroupLabel>Batch costs</GroupLabel>
              {sections.map(({ sec, lines, total }) => {
                const single = lines.length === 1 && lines[0]!.label === SECTION_LABEL[sec];
                return (
                  <Fragment key={sec}>
                    <Row label={SECTION_LABEL[sec]} amount={-total} share={ofRevenue(total)} />
                    {!single && lines.map((l) => <Row key={l.label} label={l.label} amount={-l.amount} indent />)}
                  </Fragment>
                );
              })}
              <Row label="Total batch costs" amount={-s.costs} share={ofRevenue(s.costs)} subtotal />
              {s.other_sales_cost > 0 && (
                <Row
                  label="Cost of stock sold"
                  hint="What the stock sold on other sales cost (litter is free)"
                  amount={-s.other_sales_cost}
                  share={ofRevenue(s.other_sales_cost)}
                />
              )}
              <Row
                label="Contribution"
                hint="What the batch earned before farm-wide costs"
                amount={s.contribution}
                share={ofRevenue(s.contribution)}
                strong
              />

              <GroupLabel>Farm-wide costs</GroupLabel>
              <Row label="Share of farm-wide costs" hint="Split between batches by bird-days" amount={-s.shared_costs.total} share={ofRevenue(s.shared_costs.total)} />
              {s.shared_costs.by_category.map((c) => (
                <Row key={c.label} label={c.label} amount={-c.amount} indent />
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-muted/50">
                <td className="rounded-l-lg px-3 py-3 text-base font-semibold">
                  {noSalesYet(s) ? "Spent so far" : running ? "Net profit so far" : "Net profit"}
                </td>
                <td
                  className={cn(
                    "py-3 text-right text-base font-semibold",
                    s.net_profit < 0 && !noSalesYet(s) && "text-critical"
                  )}
                >
                  {noSalesYet(s) ? formatTk(totalCost(s)) : signed(s.net_profit)}
                </td>
                <td className="rounded-r-lg py-3 pr-3 text-right text-xs text-muted-foreground">
                  {s.margin === null ? "" : pct(s.margin)}
                </td>
              </tr>
            </tfoot>
          </table>
        </CardContent>
      </Card>

      <div className="flex flex-col gap-4">
        <Card>
          <CardHeader>
            <CardTitle>Where the money went</CardTitle>
            <CardDescription>{formatTk(totalCost(s))} in total</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {spend.length === 0 ? (
              <p className="text-sm text-muted-foreground">No costs recorded yet.</p>
            ) : (
              spend.map((x) => {
                const of = totalCost(s) > 0 ? x.amount / totalCost(s) : 0;
                return (
                  <div key={x.label} className="text-sm">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="truncate">{x.label}</span>
                      <span className="shrink-0 tabular-nums">
                        {formatTk(x.amount)}
                        <span className="ml-1.5 inline-block w-9 text-right text-xs text-muted-foreground">{(of * 100).toFixed(0)}%</span>
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
                      <div className="h-full rounded-full bg-primary/70" style={{ width: `${Math.max(of * 100, 1)}%` }} />
                    </div>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Birds and money</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm tabular-nums">
              <Fact label="Placed" value={s.birds.placed.toLocaleString()} />
              <Fact label="Died" value={`${s.birds.died.toLocaleString()} · ${pct(s.birds.mortality_rate)}`} />
              <Fact label="Sold" value={s.birds.sold.toLocaleString()} />
              <Fact label="Still on the farm" value={s.birds.live.toLocaleString()} />
              <Fact label="Kg sold" value={s.kg.sold.toLocaleString()} />
              <Fact label="Cost per bird placed" value={maybe(s.per_unit.cost_per_bird)} />
              <Fact label="Received from buyers" value={formatTk(s.money.received)} />
              <Fact label="Buyers still owe" value={formatTk(s.money.due)} warn={s.money.due > 0} />
            </dl>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function GroupLabel({ children }: { children: string }) {
  return (
    <tr>
      <th colSpan={3} scope="rowgroup" className="pt-4 pb-1 text-left text-xs font-medium tracking-wide text-muted-foreground uppercase">
        {children}
      </th>
    </tr>
  );
}

function Row({
  label,
  hint,
  amount,
  share,
  strong,
  subtotal,
  muted,
  indent,
}: {
  label: string;
  hint?: string;
  amount: number;
  share?: string;
  /** A result line (contribution). */
  strong?: boolean;
  /** Closes a group: rule above, bold. */
  subtotal?: boolean;
  muted?: boolean;
  /** A detail line under its section. */
  indent?: boolean;
}) {
  const bold = strong || subtotal;
  return (
    <tr className={cn(subtotal && "border-t", (muted || indent) && "text-muted-foreground")}>
      <td className={cn("py-1.5", indent && "pl-4 text-xs", bold && "font-semibold", strong && "pt-3")}>
        {label}
        {hint && <span className="block text-xs font-normal text-muted-foreground">{hint}</span>}
      </td>
      <td className={cn("py-1.5 text-right align-top", indent && "text-xs", bold && "font-semibold", strong && "pt-3")}>{signed(amount)}</td>
      <td className={cn("py-1.5 text-right align-top text-xs text-muted-foreground", strong && "pt-3")}>{share ?? ""}</td>
    </tr>
  );
}

function Fact({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={cn("font-medium", warn && "text-warning")}>{value}</dd>
    </div>
  );
}
