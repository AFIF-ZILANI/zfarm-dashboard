import { useState } from "react";
import { Home, Scale, Wheat } from "lucide-react";
import { Bar, BarChart, CartesianGrid, LabelList, Line, LineChart, Tooltip, XAxis, YAxis } from "recharts";
import type { TooltipValueType } from "recharts";
import { Alert } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DataTable, type Column } from "@/components/shared/data-table";
import { KPICard } from "@/components/shared/kpi-card";
import { LoadError } from "@/components/shared/load-error";
import { SectionHeader } from "@/components/shared/section-header";
import { TruncatedText } from "@/components/shared/truncated-text";
import { useGetData } from "@/lib/api";
import { formatTk, humanizeEnum } from "@/lib/utils";
import { CATEGORICAL_COLORS, CHART_HEIGHT, chartAxisProps, chartGridProps, chartTooltipContentStyle, SINGLE_SERIES_STROKE } from "@/pages/analytics/chart-theme";
import { feedFormat, type BatchStock } from "@/pages/batches/tabs/batch-stock";
import { ChartCard } from "@/pages/batches/tabs/chart-card";
import {
  extraKg,
  feedDrops,
  feedGaps,
  feedRate,
  feedWeeks,
  recentDailyKg,
  settledDays,
  type ExtraKg,
  type FeedWeek,
  type Span,
} from "@/pages/batches/tabs/feeding";
import { FeedingCompareChart } from "@/pages/batches/tabs/feeding-compare-chart";
import { toFeedPeriods, type FeedDay, type FeedPeriod } from "@/pages/batches/tabs/weekly";
import type { Batch } from "@/pages/batches/types";
import type { BatchPnl, Snapshot } from "@/pages/finance/types";
import { formatStock } from "@/pages/inventory/stock-qty";

/** How the feed-used chart groups the batch's days. A month is 30 days of the batch, not a calendar month. */
const FEED_VIEWS = [
  { value: "daily", label: "Daily", days: 1 },
  { value: "weekly", label: "Weekly", days: 7 },
  { value: "ten_day", label: "10 days", days: 10 },
  { value: "monthly", label: "Monthly", days: 30 },
] as const;
type FeedView = (typeof FEED_VIEWS)[number]["value"];

const range = (s: Span) => (s.from === s.to ? `${s.from}` : `${s.from}–${s.to}`);
const daysLabel = (s: Span) => `${s.from === s.to ? "Day" : "Days"} ${range(s)}`;
const kg = (n: number) => `${Math.round(n).toLocaleString()} kg`;
const muted = <span className="text-muted-foreground">—</span>;

type RatePoint = FeedWeek & { label: string; drop: number | null };
type FeedRow = { id: string; name: string; used: string; used_kg: number | null; days: Span; price: number | null; unit: string; cost: number | null };
type HouseRow = { id: string; name: string; kg: number; rate: number | null; fcr: number | null; fcrDays: Span | null };

const twoDp = (v: unknown) => Number(v).toFixed(2);
const BAR_LABEL = "fill-muted-foreground text-xs tabular-nums";

type FeedPoint = FeedPeriod & { label: string; amount: number };

/** Feed used per period, for the whole batch or one house. `max` puts several charts on one scale. */
function FeedUsedCard({ title, points, text, max }: { title: string; points: FeedPoint[]; text: (kg: number) => string; max?: number }) {
  const total = points.reduce((s, p) => s + p.feed_kg, 0);
  return (
    <ChartCard title={title} description={total > 0 ? `${text(total)} in all` : undefined} empty={total > 0 ? null : "No feed used yet."}>
      <BarChart data={points}>
        <CartesianGrid {...chartGridProps} />
        <XAxis dataKey="label" {...chartAxisProps} />
        <YAxis {...chartAxisProps} domain={[0, max ?? "auto"]} />
        <Tooltip
          contentStyle={chartTooltipContentStyle}
          labelFormatter={(_l, items) => {
            const p = items[0]?.payload as FeedPoint | undefined;
            return p ? daysLabel(p) : "";
          }}
          formatter={(_v, _name, entry) => {
            const p = entry.payload as FeedPoint;
            return [`${text(p.feed_kg)}${p.feed_g_per_bird === null ? "" : ` · ${p.feed_g_per_bird} g per bird per day`}`, "Feed"];
          }}
        />
        <Bar dataKey="amount" fill={CATEGORICAL_COLORS[0]} radius={[4, 4, 0, 0]} maxBarSize={48} />
      </BarChart>
    </ChartCard>
  );
}

/** Everything about this batch's feed: FCR, feed per bird, what each extra kg costs, and how it compares. */
export function FeedingTab({ batch }: { batch: Batch }) {
  const [view, setView] = useState<FeedView>("weekly");
  // Both are the same queries the Consumption, Weight and Financials pages use.
  const stock = useGetData<BatchStock>(`/analytics/batches/${batch.id}/stock`, ["analytics", "batch-stock", batch.id]);
  const pnl = useGetData<BatchPnl>(`/analytics/batches/${batch.id}/pnl`, ["analytics", "pnl", batch.id]);

  const header = <SectionHeader title="Feeding" description="Feed given to this batch, and how well it turned into weight" />;
  const error = stock.error ?? pnl.error;
  if (error)
    return (
      <div className="flex flex-col gap-6">
        {header}
        <LoadError what="this batch's feed" error={error} onRetry={() => Promise.all([stock.refetch(), pnl.refetch()])} />
      </div>
    );
  const data = stock.data;
  const statement = pnl.data?.statement;
  if (!data || !statement)
    return (
      <div className="flex flex-col gap-6">
        {header}
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {["fcr", "used", "rate", "cost"].map((k) => (
            <KPICard key={k} label="Loading" isLoading />
          ))}
        </div>
        <Skeleton style={{ height: CHART_HEIGHT }} className="w-full" />
      </div>
    );

  const running = batch.status === "RUNNING";
  const feed = feedFormat(data.items);
  const feedItems = data.items.filter((i) => i.category === "FEED" && i.used > 0);
  const daily = settledDays(data.daily, running);
  const gaps = feedGaps(daily);
  const weeks = feedWeeks(daily, gaps);
  const drops = feedDrops(daily);
  const totalKg = data.daily.reduce((s, d) => s + d.feed_kg, 0);
  const lastDay = daily.at(-1)?.day ?? 0;

  // ── top figures ──
  const current: Snapshot | null = statement.snapshot.current;
  const fcr = current?.fcr ?? null;
  const fcrTo = current ? (current.day ?? lastDay + 1) : 0;
  // A hole before the weighing means feed eaten but not counted: the FCR reads better than it was.
  const fcrMissing = fcr !== null && gaps.some((g) => g.from < fcrTo);
  const week = weeks.findLast((w) => w.full && !w.missing && w.feed_g_per_bird !== null);
  const costKnown = feedItems.every((i) => i.cost !== null);
  const feedCost = feedItems.reduce((s, i) => s + (i.cost ?? 0), 0);
  const allCosts = statement.costs + statement.shared_costs.total;
  const perDay = recentDailyKg(daily, gaps);
  const feedStock = data.feed_stock;
  const daysLeft = feedStock && perDay ? Math.floor(feedStock.houses_kg / perDay) : null;

  // ── charts ──
  const ratePoints: RatePoint[] = weeks.map((w) => ({
    ...w,
    feed_g_per_bird: w.missing ? null : w.feed_g_per_bird,
    label: range(w),
    drop: drops.find((d) => d.to >= w.from && d.to <= w.to)?.percent ?? null,
  }));
  const weighings = statement.snapshot.weighings;
  const fcrPoints = weighings.flatMap((w) =>
    w.day === null || w.fcr === null ? [] : [{ ...w, label: `Day ${w.day}`, value: Number(w.fcr.toFixed(2)), missing: gaps.some((g) => g.from < w.day!) }],
  );
  const extra = extraKg(weighings, daily, gaps, costKnown);
  const extraPoints = extra.filter((e) => e.feed_per_kg !== null).map((e) => ({ ...e, label: range(e) }));
  const viewDays = FEED_VIEWS.find((v) => v.value === view)!.days;
  const feedPoints = (days: FeedDay[]): FeedPoint[] =>
    toFeedPeriods(days, viewDays).map((p) => ({ ...p, label: range(p), amount: Number((p.feed_kg / feed.size).toFixed(2)) }));
  const housePoints = data.feed_by_house
    .map((h) => ({ id: h.house_id, name: h.house_name, points: feedPoints(h.daily) }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const highest = Math.max(...housePoints.flatMap((h) => h.points.map((p) => p.amount)));
  // Up to a round number (56 to 60, 198 to 200), so the scale's top isn't an odd one.
  const step = 10 ** Math.floor(Math.log10(highest)) / 2;
  const houseMax = Math.ceil(highest / step) * step;

  // ── tables ──
  const feedRows: FeedRow[] = feedItems.flatMap((i) => {
    const f = data.feed_items.find((x) => x.item_id === i.item_id);
    if (!f) return [];
    return [
      {
        id: i.item_id,
        name: i.item_name,
        used: formatStock(i.used, i),
        used_kg: f.used_kg,
        days: { from: f.first_day, to: f.last_day },
        price: i.unit_cost === null ? null : f.used_kg ? (i.unit_cost * i.used) / f.used_kg : i.unit_cost,
        unit: f.used_kg ? "kg" : humanizeEnum(i.unit).toLowerCase(),
        cost: i.cost,
      },
    ];
  });
  feedRows.sort((a, b) => a.days.from - b.days.from);
  const houseRows: HouseRow[] = data.feed_by_house
    .map((h) => {
      const snap = (statement.snapshot.houses ?? []).findLast((s) => s.house_id === h.house_id && s.fcr !== null);
      return {
        id: h.house_id,
        name: h.house_name,
        kg: h.daily.reduce((s, d) => s + d.feed_kg, 0),
        rate: week ? feedRate(h.daily, week) : null,
        fcr: snap?.fcr ?? null,
        fcrDays: snap ? { from: snap.since_day, to: snap.day - 1 } : null,
      };
    })
    .sort((a, b) => b.kg - a.kg);

  const extraColumns: Column<ExtraKg>[] = [
    { key: "days", header: "Between weighings", render: (e) => daysLabel(e), sortValue: (e) => e.from, exportValue: (e) => daysLabel(e) },
    { key: "feed", header: "Feed", render: (e) => kg(e.feed_kg), numeric: true, sortValue: (e) => e.feed_kg, exportValue: (e) => Math.round(e.feed_kg) },
    { key: "gain", header: "Weight gained", render: (e) => kg(e.gain_kg), numeric: true, sortValue: (e) => e.gain_kg, exportValue: (e) => Math.round(e.gain_kg) },
    {
      key: "per_kg",
      header: "Feed per extra kg",
      render: (e) => (e.feed_per_kg !== null ? `${e.feed_per_kg.toFixed(2)} kg` : e.missing ? <span className="text-muted-foreground">Records missing</span> : muted),
      numeric: true,
      sortValue: (e) => e.feed_per_kg ?? -1,
      exportValue: (e) => e.feed_per_kg,
    },
    {
      key: "cost",
      header: "Feed cost per extra kg",
      render: (e) => (e.cost_per_kg !== null ? formatTk(e.cost_per_kg) : muted),
      numeric: true,
      sortValue: (e) => e.cost_per_kg ?? -1,
      exportValue: (e) => e.cost_per_kg,
    },
  ];
  const feedColumns: Column<FeedRow>[] = [
    { key: "feed", header: "Feed", render: (f) => <TruncatedText text={f.name} className="max-w-64 font-medium" />, sortValue: (f) => f.name, exportValue: (f) => f.name },
    { key: "days", header: "Used on", render: (f) => daysLabel(f.days), sortValue: (f) => f.days.from, exportValue: (f) => daysLabel(f.days) },
    { key: "used", header: "Amount", render: (f) => f.used, numeric: true, sortValue: (f) => f.used_kg ?? -1, exportValue: (f) => f.used },
    { key: "price", header: "Price", render: (f) => (f.price === null ? "No price" : `${formatTk(f.price)} / ${f.unit}`), numeric: true, sortValue: (f) => f.price ?? -1, exportValue: (f) => f.price },
    { key: "cost", header: "Cost", render: (f) => (f.cost === null ? "No price" : formatTk(f.cost)), numeric: true, sortValue: (f) => f.cost ?? -1, exportValue: (f) => f.cost },
  ];
  const houseColumns: Column<HouseRow>[] = [
    { key: "house", header: "House", render: (h) => h.name, sortValue: (h) => h.name },
    { key: "kg", header: "Feed used", render: (h) => feed.text(h.kg), numeric: true, sortValue: (h) => h.kg, exportValue: (h) => h.kg },
    { key: "rate", header: "Per bird per day", render: (h) => (h.rate === null ? muted : `${h.rate} g`), numeric: true, sortValue: (h) => h.rate ?? -1, exportValue: (h) => h.rate },
    {
      key: "fcr",
      header: "FCR",
      render: (h) =>
        h.fcr === null || !h.fcrDays ? (
          muted
        ) : (
          <div>
            {h.fcr.toFixed(2)}
            <p className="text-xs text-muted-foreground">{daysLabel(h.fcrDays).toLowerCase()}</p>
          </div>
        ),
      numeric: true,
      sortValue: (h) => h.fcr ?? -1,
      exportValue: (h) => h.fcr,
    },
  ];

  const recentDrop = running ? drops.findLast((d) => lastDay - d.to < 3) : undefined;
  const salePrice = statement.per_unit.avg_price_per_kg;
  const noKg = data.feed_items.some((f) => f.used_kg === null);

  return (
    <div className="flex flex-col gap-6">
      {header}

      {recentDrop && (
        <Alert tone="warning" title={`Feed per bird fell ${recentDrop.percent}% on ${daysLabel(recentDrop).toLowerCase()}`}>
          That is against the three days before. Check for sickness, heat, water or a missed entry.
        </Alert>
      )}
      {gaps.length > 0 && (
        <Alert tone="warning" title="Some feed records are missing">
          No feed was recorded on {gaps.slice(0, 3).map((g) => daysLabel(g).toLowerCase()).join(", ")}
          {gaps.length > 3 && ` and ${gaps.length - 3} more stretches`}.{" "}
          {fcrMissing ? "If the birds were fed then, the real FCR is higher than shown." : "Figures that need those days are left out."}
        </Alert>
      )}
      {noKg && (
        <Alert tone="warning" title="One feed has no weight in kg">
          It is left out of the kg totals, and FCR can't be worked out until its unit has a kg conversion.
        </Alert>
      )}

      <div className={`grid grid-cols-2 gap-4 ${feedStock ? "lg:grid-cols-5" : "lg:grid-cols-4"}`}>
        <KPICard
          label="FCR"
          value={fcr === null ? undefined : fcr.toFixed(2)}
          tone={fcrMissing ? "warning" : undefined}
          hint={fcr === null ? "needs a weighing after day 1" : `${current?.day ? `weighed day ${current.day}` : "final"}${fcrMissing ? ", records missing" : ""}`}
        />
        <KPICard label={`Feed used (${feed.unit})`} value={Math.round(totalKg / feed.size).toLocaleString()} hint={feed.unit === "bags" ? kg(totalKg) : undefined} />
        <KPICard label="Per bird per day" value={week ? `${week.feed_g_per_bird} g` : undefined} hint={week ? daysLabel(week).toLowerCase() : "needs a full week of records"} />
        <KPICard
          label="Feed cost"
          money={feedCost}
          hint={!costKnown ? "some feed has no price" : allCosts > 0 ? `${Math.round((feedCost / allCosts) * 100)}% of all costs` : undefined}
        />
        {feedStock && (
          <KPICard
            label="Feed left"
            value={feedStock.houses_kg === 0 ? "None" : daysLeft === null ? undefined : `${daysLeft} day${daysLeft === 1 ? "" : "s"}`}
            hint={`${kg(feedStock.houses_kg)} in its houses, ${kg(feedStock.warehouse_kg)} in the warehouse for all batches`}
          />
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <ChartCard
          title="Feed per bird per day"
          description={drops.length > 0 ? "Grams, by days of the batch. Orange: a drop of 20% or more." : "Grams, by days of the batch"}
          empty={ratePoints.some((w) => w.feed_g_per_bird !== null) ? null : "No week with complete feed records yet."}
        >
          <LineChart data={ratePoints}>
            <CartesianGrid {...chartGridProps} />
            <XAxis dataKey="label" {...chartAxisProps} />
            <YAxis {...chartAxisProps} allowDecimals={false} />
            <Tooltip
              contentStyle={chartTooltipContentStyle}
              labelFormatter={(l) => `Days ${l}`}
              formatter={(v: TooltipValueType | undefined, _name, entry) => {
                const w = entry.payload as RatePoint;
                return [`${v} g · ${feed.text(w.feed_kg)}${w.drop === null ? "" : ` · fell ${w.drop}% within 3 days`}`, "Feed"];
              }}
            />
            <Line
              type="linear"
              dataKey="feed_g_per_bird"
              stroke={SINGLE_SERIES_STROKE}
              strokeWidth={2}
              isAnimationActive={false}
              dot={({ key, cx, cy, payload }) => {
                const w = payload as RatePoint;
                if (w.feed_g_per_bird === null) return <g key={key} />;
                return <circle key={key} cx={cx} cy={cy} r={w.drop === null ? 4 : 6} fill={w.drop === null ? SINGLE_SERIES_STROKE : "var(--color-warning)"} stroke="var(--color-card)" strokeWidth={2} />;
              }}
            />
          </LineChart>
        </ChartCard>

        <ChartCard
          title="FCR at each weighing"
          description="All feed since day 1 for each kg gained. Lower is better."
          empty={fcrPoints.length > 0 ? null : "Shows after the first weighing past day 1."}
        >
          <BarChart data={fcrPoints} margin={{ top: 20 }}>
            <CartesianGrid {...chartGridProps} />
            <XAxis dataKey="label" {...chartAxisProps} />
            <YAxis {...chartAxisProps} />
            <Tooltip
              contentStyle={chartTooltipContentStyle}
              formatter={(v: TooltipValueType | undefined, _name, entry) => {
                const w = entry.payload as (typeof fcrPoints)[number];
                return [`${v} (${kg(w.feed_kg ?? 0)} feed ÷ ${kg(w.gain_kg ?? 0)} gained)${w.missing ? " · feed records missing before this" : ""}`, "FCR"];
              }}
            />
            <Bar dataKey="value" fill={SINGLE_SERIES_STROKE} radius={[4, 4, 0, 0]} maxBarSize={48}>
              <LabelList dataKey="value" position="top" className={BAR_LABEL} formatter={twoDp} />
            </Bar>
          </BarChart>
        </ChartCard>
      </div>

      <div className="flex flex-col gap-3">
        <ChartCard
          title="Feed for each extra kg"
          description="Kg of feed for each kg gained between two weighings. FCR averages the whole batch; this shows the latest stretch on its own."
          empty={extraPoints.length > 0 ? null : "Needs two weighings with complete feed records between them."}
        >
          <BarChart data={extraPoints} margin={{ top: 20 }}>
            <CartesianGrid {...chartGridProps} />
            <XAxis dataKey="label" {...chartAxisProps} />
            <YAxis {...chartAxisProps} />
            <Tooltip
              contentStyle={chartTooltipContentStyle}
              labelFormatter={(l) => `Days ${l}`}
              formatter={(v: TooltipValueType | undefined, _name, entry) => {
                const e = entry.payload as ExtraKg;
                return [`${v} kg of feed${e.cost_per_kg === null ? "" : ` · ${formatTk(e.cost_per_kg)}`}`, "Each extra kg"];
              }}
            />
            <Bar dataKey="feed_per_kg" fill={SINGLE_SERIES_STROKE} radius={[4, 4, 0, 0]} maxBarSize={48}>
              <LabelList dataKey="feed_per_kg" position="top" className={BAR_LABEL} formatter={twoDp} />
            </Bar>
          </BarChart>
        </ChartCard>
        <DataTable
          columns={extraColumns}
          rows={extra}
          rowKey={(e) => `${e.from}`}
          exportable
          exportName={`${batch.batch_code}-feed-per-extra-kg`}
          empty={{ icon: Scale, title: "Needs a weighing after day 1" }}
          footer={
            salePrice === null
              ? "Once feed for an extra kg costs close to your selling price, keeping the birds longer earns little."
              : `This batch has sold at ${formatTk(salePrice)} per kg on average. As feed cost per extra kg nears that, keeping the birds longer earns less.`
          }
        />
      </div>

      <FeedingCompareChart batch={batch} />

      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-medium">Feed used ({feed.unit})</h3>
          <Tabs value={view} onValueChange={(v) => setView(v as FeedView)}>
            <TabsList>
              {FEED_VIEWS.map((v) => (
                <TabsTrigger key={v.value} value={v.value}>
                  {v.label}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        </div>
        <FeedUsedCard title="All houses" points={feedPoints(data.daily)} text={feed.text} />
        {housePoints.length > 1 && (
          <>
            <p className="text-xs text-muted-foreground">Each house on the same scale, so the bars compare.</p>
            <div className="grid gap-4 lg:grid-cols-2">
              {housePoints.map((h) => (
                <FeedUsedCard key={h.id} title={h.name} points={h.points} text={feed.text} max={houseMax} />
              ))}
            </div>
          </>
        )}
      </div>

      <div className="flex flex-col gap-3">
        <h3 className="text-sm font-medium">Feed by type</h3>
        <DataTable columns={feedColumns} rows={feedRows} rowKey={(f) => f.id} exportable exportName={`${batch.batch_code}-feed`} empty={{ icon: Wheat, title: "No feed used yet" }} />
      </div>

      <div className="flex flex-col gap-3">
        <h3 className="text-sm font-medium">House by house</h3>
        <DataTable
          columns={houseColumns}
          rows={houseRows}
          rowKey={(h) => h.id}
          empty={{ icon: Home, title: "No feed used yet" }}
          footer={`${week ? `Per bird per day is for ${daysLabel(week).toLowerCase()}. ` : ""}Moving birds can restart a house's FCR, so its days are shown.`}
        />
      </div>
    </div>
  );
}
