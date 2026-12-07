import { useState } from "react";
import { useQueries } from "@tanstack/react-query";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import { apiFetch, useAllRows, type Paginated } from "@/lib/api";
import { fetchAllPages } from "@/lib/all-pages";
import { cn } from "@/lib/utils";
import { CATEGORICAL_COLORS, CHART_HEIGHT, chartAxisProps, chartGridProps, chartTooltipContentStyle, SINGLE_SERIES_STROKE } from "@/pages/analytics/chart-theme";
import type { Batch, MortalityLog } from "@/pages/batches/types";
import { compareRows, pickPeers } from "@/pages/batches/tabs/mortality-compare";

const STATUS_LABEL: Record<Batch["status"], string> = { RUNNING: "Running", SOLD: "Sold", CLOSED: "Closed" };

/** This batch's mortality curve against the other running batches and the last three finished ones,
 *  lined up by day of batch and scaled to % of chicks placed, so batches of any size compare fairly. */
export function MortalityCompareChart({ batch }: { batch: Batch }) {
  const [view, setView] = useState<"cum" | "day">("cum");
  const [hidden, setHidden] = useState<Set<string>>(new Set());

  const { data: batchList, isLoading: batchesLoading } = useAllRows<Batch>("/batches");
  const peers = pickPeers(batch, batchList?.results ?? []);
  const series = [batch, ...peers];

  // Same query key as useAllRows, so this batch's logs come straight from the table's cache.
  const logQueries = useQueries({
    queries: series.map((b) => {
      const endpoint = `/mortality-logs?batch_id=${b.id}`;
      return {
        queryKey: ["mortality-logs", "all-rows", endpoint],
        queryFn: () => fetchAllPages<MortalityLog>(endpoint, (url) => apiFetch<Paginated<MortalityLog>>(url)),
        staleTime: 60_000,
      };
    }),
  });
  const logsLoading = logQueries.some((q) => q.isLoading);
  const rows = compareRows(series, Object.fromEntries(series.map((b, i) => [b.id, logQueries[i]?.data?.results ?? []])));

  const color = (i: number) => (i === 0 ? SINGLE_SERIES_STROKE : CATEGORICAL_COLORS[i - 1]!);
  const total = (id: string) => {
    const last = rows.findLast((r) => r[`${id}:cum`] !== undefined);
    return last ? `${last[`${id}:cum`]!.toFixed(1)}%` : "—";
  };
  const toggle = (id: string) =>
    setHidden((h) => {
      const next = new Set(h);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <CardTitle className="text-sm font-medium text-muted-foreground">Compared with other batches</CardTitle>
          <CardDescription className="text-xs">
            {view === "cum" ? "Total deaths so far" : "Deaths that day"}, as % of chicks placed, by day of batch
          </CardDescription>
        </div>
        <Tabs value={view} onValueChange={(v) => setView(v as typeof view)}>
          <TabsList>
            <TabsTrigger value="cum">Cumulative</TabsTrigger>
            <TabsTrigger value="day">Per day</TabsTrigger>
          </TabsList>
        </Tabs>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {batchesLoading || logsLoading ? (
          <Skeleton style={{ height: CHART_HEIGHT }} className="w-full" />
        ) : peers.length === 0 ? (
          <div className="flex items-center justify-center text-sm text-muted-foreground" style={{ height: CHART_HEIGHT }}>
            No other batches to compare with yet.
          </div>
        ) : (
          <>
            <ResponsiveContainer width="100%" height={CHART_HEIGHT}>
              <LineChart data={rows}>
                <CartesianGrid {...chartGridProps} />
                <XAxis dataKey="day" {...chartAxisProps} minTickGap={24} />
                <YAxis {...chartAxisProps} unit="%" width={48} tickFormatter={(v: number) => (view === "cum" ? v.toFixed(0) : v.toFixed(2))} />
                <Tooltip
                  contentStyle={chartTooltipContentStyle}
                  itemStyle={{ color: "var(--color-foreground)" }}
                  labelFormatter={(day) => `Day ${day}`}
                  itemSorter={(item) => -Number(item.value ?? 0)}
                  formatter={(v, name, item) => {
                    const id = String(item.dataKey).split(":")[0];
                    const birds = (item.payload as Record<string, number>)[`${id}:${view}N`];
                    return [`${Number(v).toFixed(2)}% (${birds?.toLocaleString()} birds)`, name];
                  }}
                />
                {series.map((b, i) => (
                  <Line
                    key={b.id}
                    dataKey={`${b.id}:${view}`}
                    name={i === 0 ? `${b.batch_code} (this batch)` : b.batch_code}
                    stroke={color(i)}
                    strokeWidth={i === 0 ? 2.5 : 1.5}
                    strokeDasharray={b.status === "RUNNING" ? undefined : "5 4"}
                    dot={false}
                    activeDot={{ r: 4 }}
                    hide={hidden.has(b.id)}
                    isAnimationActive={false}
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
            <ul className="flex flex-wrap gap-2">
              {series.map((b, i) => (
                <li key={b.id}>
                  <button
                    type="button"
                    aria-pressed={!hidden.has(b.id)}
                    onClick={() => toggle(b.id)}
                    className={cn(
                      "flex items-center gap-2 rounded-md border px-2.5 py-1 text-xs transition-opacity hover:bg-muted",
                      hidden.has(b.id) && "opacity-40",
                    )}
                  >
                    <svg width="16" height="4" aria-hidden className="shrink-0">
                      <line
                        x1="0"
                        y1="2"
                        x2="16"
                        y2="2"
                        stroke={color(i)}
                        strokeWidth={i === 0 ? 3 : 2}
                        strokeDasharray={b.status === "RUNNING" ? undefined : "4 3"}
                      />
                    </svg>
                    <span className={cn(i === 0 && "font-semibold")}>{b.batch_code}</span>
                    <span className="text-muted-foreground">{i === 0 ? "This batch" : STATUS_LABEL[b.status]}</span>
                    <span className="tabular-nums">{total(b.id)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </CardContent>
    </Card>
  );
}
