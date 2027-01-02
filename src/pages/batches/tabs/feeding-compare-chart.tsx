import { useState } from "react";
import { useQueries } from "@tanstack/react-query";
import { CartesianGrid, Line, LineChart, Tooltip, XAxis, YAxis } from "recharts";
import { LoadError } from "@/components/shared/load-error";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { apiFetch, useAllRows, useGetData } from "@/lib/api";
import { CATEGORICAL_COLORS, CHART_HEIGHT, chartAxisProps, chartGridProps, chartTooltipContentStyle, SINGLE_SERIES_STROKE } from "@/pages/analytics/chart-theme";
import type { BatchStock } from "@/pages/batches/tabs/batch-stock";
import { ChartCard } from "@/pages/batches/tabs/chart-card";
import { comparePoints, settledDays, type Metric } from "@/pages/batches/tabs/feeding";
import { pickPeers } from "@/pages/batches/tabs/mortality-compare";
import type { Batch } from "@/pages/batches/types";
import type { BatchStatement } from "@/pages/finance/types";

const METRICS: Record<Metric, { label: string; description: string; unit: string }> = {
  fcr: { label: "FCR", description: "FCR at each weighing. Lower is better.", unit: "" },
  weight: { label: "Weight", description: "Average weight at each weighing", unit: " g" },
  rate: { label: "Feed per bird", description: "Grams per bird per day, each full week", unit: " g" },
};

/** This batch beside the other running ones and the latest finished ones, at the same age. A batch's feed
 *  figures stop where its records have a hole, so a badly recorded batch can't look like a good one. */
export function FeedingCompareChart({ batch }: { batch: Batch }) {
  const [metric, setMetric] = useState<Metric>("fcr");
  const batches = useAllRows<Batch>("/batches");
  const statements = useGetData<BatchStatement[]>("/analytics/batches-pnl", ["analytics", "batches-pnl"]);
  const series = [batch, ...pickPeers(batch, batches.data?.results ?? [])];

  // Same keys as each batch's own page, so they share one cache.
  const stocks = useQueries({
    queries: series.map((b) => ({
      queryKey: ["analytics", "batch-stock", b.id],
      queryFn: () => apiFetch<BatchStock>(`/analytics/batches/${b.id}/stock`),
      staleTime: 60_000,
    })),
  });

  if (batches.isLoading || statements.isLoading || stocks.some((q) => q.isLoading))
    return <Skeleton style={{ height: CHART_HEIGHT }} className="w-full" />;
  const failed = [batches, statements, ...stocks].filter((q) => q.error);
  if (failed.length > 0)
    return <LoadError what="the comparison" error={failed[0]!.error} onRetry={() => Promise.all(failed.map((q) => q.refetch()))} compact />;

  const lines = series.map((b, i) => {
    const statement = statements.data?.find((s) => s.batch.id === b.id);
    const daily = stocks[i]?.data?.daily ?? [];
    return {
      id: b.id,
      code: b.batch_code,
      status: b.status,
      color: i === 0 ? SINGLE_SERIES_STROKE : CATEGORICAL_COLORS[i - 1]!,
      points: comparePoints(metric, statement?.snapshot.weighings ?? [], settledDays(daily, b.status === "RUNNING")),
    };
  });
  // The Day-1 chick weight alone is no curve.
  const has = (l: (typeof lines)[number]) => l.points.some((p) => p.day > 1);
  const drawn = lines.filter(has);
  const leftOut = lines.filter((l) => !has(l)).map((l) => l.code);

  const byDay = new Map<number, { day: number } & Record<string, number>>();
  for (const l of drawn)
    for (const p of l.points) {
      const row = byDay.get(p.day) ?? { day: p.day };
      row[l.id] = p.value;
      byDay.set(p.day, row);
    }
  const rows = [...byDay.values()].sort((a, b) => a.day - b.day);
  const { description, unit } = METRICS[metric];

  return (
    <div className="flex flex-col gap-3">
      <ChartCard
        title="Compared with other batches at the same age"
        description={description}
        empty={drawn.length === 0 ? "No batch has enough complete records for this yet." : null}
        action={
          <Tabs value={metric} onValueChange={(v) => setMetric(v as Metric)}>
            <TabsList>
              {(Object.keys(METRICS) as Metric[]).map((m) => (
                <TabsTrigger key={m} value={m}>
                  {METRICS[m].label}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        }
      >
        <LineChart data={rows}>
          <CartesianGrid {...chartGridProps} />
          <XAxis dataKey="day" type="number" domain={["dataMin", "dataMax"]} ticks={rows.map((r) => r.day)} tickFormatter={(d) => `Day ${d}`} minTickGap={16} {...chartAxisProps} />
          <YAxis {...chartAxisProps} />
          <Tooltip
            contentStyle={chartTooltipContentStyle}
            itemStyle={{ color: "var(--color-foreground)" }}
            labelFormatter={(d) => `Day ${d}`}
            formatter={(v, name) => [`${Number(v).toLocaleString()}${unit}`, name]}
          />
          {drawn.map((l) => (
            <Line
              key={l.id}
              dataKey={l.id}
              name={l.id === batch.id ? `${l.code} (this batch)` : l.code}
              stroke={l.color}
              strokeWidth={l.id === batch.id ? 2.5 : 2}
              strokeDasharray={l.status === "RUNNING" ? undefined : "5 4"}
              dot={{ r: 4, fill: l.color, stroke: "var(--color-card)", strokeWidth: 2, strokeDasharray: "0" }}
              connectNulls
              isAnimationActive={false}
            />
          ))}
        </LineChart>
      </ChartCard>
      <ul className="flex flex-wrap gap-x-5 gap-y-2 px-1 text-xs">
        {drawn.map((l) => {
          const last = l.points.at(-1)!;
          return (
            <li key={l.id} className="flex items-center gap-2">
              <span className="size-2.5 shrink-0 rounded-full" style={{ background: l.color }} />
              <span className={l.id === batch.id ? "font-semibold" : ""}>{l.code}</span>
              <span className="text-muted-foreground tabular-nums">
                {last.value.toLocaleString()}
                {unit} on day {last.day}
              </span>
            </li>
          );
        })}
      </ul>
      {leftOut.length > 0 && (
        <p className="px-1 text-xs text-muted-foreground">
          Not shown: {leftOut.join(", ")}. {metric === "weight" ? "No weighing after day 1." : "Too early, or feed records are missing from the start."}
        </p>
      )}
    </div>
  );
}
