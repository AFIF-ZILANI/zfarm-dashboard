import { useState } from "react";
import { BatchReadOnly } from "@/pages/batches/batch-read-only";
import { Plus, Scale } from "lucide-react";
import { Bar, BarChart, CartesianGrid, LabelList, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { TooltipValueType } from "recharts";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import { DataTable, type Column } from "@/components/shared/data-table";
import { SectionHeader } from "@/components/shared/section-header";
import { useGetData, useAllRows } from "@/lib/api";
import { formatDate, formatMoney, formatTk } from "@/lib/utils";
import type { Batch, WeightRecord } from "@/pages/batches/types";
import { WeightFormDialog } from "@/pages/batches/tabs/weight-form-dialog";
import { CHART_HEIGHT, chartAxisProps, chartGridProps, chartTooltipContentStyle, SINGLE_SERIES_STROKE } from "@/pages/analytics/chart-theme";
import type { BatchPnl } from "@/pages/finance/types";
import type { House } from "@/pages/houses/types";

/** One weighing on the chart: the batch's (All houses) or one house's. */
type Point = {
  dayNo: number;
  day: string;
  weight: number;
  fcr: number | null;
  feed_kg: number | null;
  gain_kg: number | null;
  cost_per_kg: number | null;
  since_day: number;
  moved_in: number;
};

export function WeightTab({ batch }: { batch: Batch }) {
  const [formOpen, setFormOpen] = useState(false);
  const [chart, setChart] = useState<"curve" | "gain" | "fcr">("curve");
  const [house, setHouse] = useState("all");

  const { data, isLoading, error: listError, refetch: refetchList } = useAllRows<WeightRecord>(`/weight-records?batch_id=${batch.id}`);
  // Same query as the Financials tab: the server's figures at each weighing (one formula for every page).
  const { data: pnl, isLoading: pnlLoading } = useGetData<BatchPnl>(`/analytics/batches/${batch.id}/pnl`, ["analytics", "pnl", batch.id]);
  const chartsLoading = isLoading || pnlLoading;

  const { data: houseList } = useAllRows<House>("/houses");
  const houseName = (id: string) => houseList?.results.find((h) => h.id === id)?.name ?? batch.houseBalances.find((b) => b.house_id === id)?.house.name ?? id;

  // Each weighing day's average across its houses, by their birds: Σ(house avg × birds) ÷ Σ birds.
  const batchSeries = (pnl?.statement.snapshot.weighings ?? []).flatMap((w) =>
    w.day === null || w.avg_weight_g === null
      ? []
      : [{ ...w, dayNo: w.day, day: `Day ${w.day}`, weight: w.avg_weight_g, since_day: 1, moved_in: 0 }],
  );
  // One house's own weighings. A bird move either carried a recent weighing's weight or restarted the house's
  // count at its next weighing, so its FCR isn't thrown off by a transfer (see lib/batch-snapshot houseSnapshots).
  const houseSnaps = pnl?.statement.snapshot.houses ?? [];
  const houseIds = [...new Set(houseSnaps.map((h) => h.house_id))];
  const growthSeries: Point[] =
    house === "all"
      ? batchSeries
      : houseSnaps
          .filter((h) => h.house_id === house)
          .map((h) => ({ ...h, dayNo: h.day, day: `Day ${h.day}`, weight: h.avg_weight_g, cost_per_kg: null }));

  // Gain since the sample before, by batch day; the first point is the Day-1 start weight, so it has no bar.
  // Bars are g/day (average daily gain): samples aren't evenly spaced, so a total over 12 days would
  // tower over one over 7 days at the same growth rate. The total stays as the bar's label.
  // In one house, birds moved in between two weighings change its average by mixing, not growth: that bar is held.
  const gainSeries = growthSeries.map(({ dayNo, day, weight, moved_in }, i) => {
    // The first point is the start weight: the baseline, a zero-height bar labelled with the weight itself.
    if (i === 0)
      return { day, dayNo, gain: 0, days: 0, perDay: 0, start: Math.round(weight), movedIn: 0, label: `${Math.round(weight)}g` };
    const prev = growthSeries[i - 1]!;
    const gain = weight - prev.weight;
    const days = Math.max(dayNo - prev.dayNo, 1);
    if (moved_in > 0) return { day, dayNo, gain: 0, days, perDay: 0, start: undefined, movedIn: moved_in, label: "moved in" };
    return {
      day,
      dayNo,
      gain: Math.round(gain),
      days,
      perDay: Math.round((gain / days) * 10) / 10,
      start: undefined,
      movedIn: 0,
      label: `${gain >= 0 ? "+" : ""}${Math.round(gain)}g`,
    };
  });

  // FCR at each weighing: weighed day 8 = feed of days 1-7 ÷ weight gained since placement.
  const fcrSeries = growthSeries.filter((w) => w.fcr !== null);
  // This house's count was restarted by a move and hasn't reached a weighing past the restart yet.
  const restartedAt = house !== "all" && fcrSeries.length === 0 ? growthSeries.findLast((w) => w.since_day === w.dayNo && w.dayNo > 1)?.dayNo : undefined;

  const latest = batchSeries.at(-1);
  const previous = batchSeries.at(-2);
  const gain = latest && previous ? latest.weight - previous.weight : undefined;

  const columns: Column<WeightRecord>[] = [
    { key: "date", header: "Date", render: (w) => formatDate(w.date), sortValue: (w) => w.date },
    { key: "house", header: "House", render: (w) => houseName(w.house_id), sortValue: (w) => houseName(w.house_id) },
    {
      key: "avg",
      header: "Avg weight (g)",
      render: (w) => formatMoney(w.average_wt_grams),
      numeric: true,
      sortValue: (w) => parseFloat(w.average_wt_grams),
    },
    { key: "sample", header: "Sample size", render: (w) => w.sample_size, numeric: true, sortValue: (w) => w.sample_size },
    {
      key: "note",
      header: "Note",
      // Long notes cut off with an ellipsis (full text on hover); no note shows a dash.
      render: (w) =>
        w.note ? (
          <span className="block max-w-[28ch] truncate" title={w.note}>
            {w.note}
          </span>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
      sortValue: (w) => w.note ?? "",
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <SectionHeader
          title="Weight samples"
          description={
            latest
              ? `Latest average ${formatMoney(latest.weight)} g${gain !== undefined ? ` · ${gain >= 0 ? "+" : ""}${formatMoney(gain)} g since the previous sample` : ""}`
              : "Sample birds regularly to track the growth curve."
          }
        >
          {batch.status === "RUNNING" ? (
            <Button size="sm" onClick={() => setFormOpen(true)}>
              <Plus />
              Log weight
            </Button>
          ) : (
            <BatchReadOnly status={batch.status} />
          )}
        </SectionHeader>

        <Card>
          <CardHeader className="flex flex-col gap-3">
            <div className="flex w-full flex-row items-center justify-between gap-4">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                {chart === "curve" ? "Growth curve" : chart === "gain" ? "Daily weight gain between samples" : "FCR at each weighing"}
              </CardTitle>
              <Tabs value={chart} onValueChange={(v) => setChart(v as typeof chart)}>
                <TabsList>
                  <TabsTrigger value="curve">Growth curve</TabsTrigger>
                  <TabsTrigger value="gain">Weight gain</TabsTrigger>
                  <TabsTrigger value="fcr">FCR</TabsTrigger>
                </TabsList>
              </Tabs>
            </div>
            {houseIds.length > 1 && (
              <Tabs value={house} onValueChange={(v) => setHouse(v as string)} className="w-full">
                <TabsList className="flex-wrap justify-start group-data-horizontal/tabs:h-auto">
                  <TabsTrigger value="all" className="h-7 flex-none">
                    All houses
                  </TabsTrigger>
                  {houseIds.map((id) => (
                    <TabsTrigger key={id} value={id} className="h-7 flex-none">
                      {houseName(id)}
                    </TabsTrigger>
                  ))}
                </TabsList>
              </Tabs>
            )}
          </CardHeader>
          <CardContent>
            {chartsLoading && <Skeleton style={{ height: CHART_HEIGHT }} className="w-full" />}
            {!chartsLoading && growthSeries.length === 0 && (
              <div className="flex items-center justify-center text-sm text-muted-foreground" style={{ height: CHART_HEIGHT }}>
                No weight samples logged yet — the curve appears after the first entry.
              </div>
            )}
            {!chartsLoading && growthSeries.length > 0 && chart === "curve" && (
              <ResponsiveContainer width="100%" height={CHART_HEIGHT}>
                <LineChart data={growthSeries}>
                  <CartesianGrid {...chartGridProps} />
                  <XAxis dataKey="day" {...chartAxisProps} />
                  <YAxis {...chartAxisProps} />
                  <Tooltip
                    contentStyle={chartTooltipContentStyle}
                    formatter={(v: TooltipValueType | undefined) => [`${v} g`, "Avg weight"]}
                  />
                  <Line type="monotone" dataKey="weight" name="Avg weight (g)" stroke={SINGLE_SERIES_STROKE} strokeWidth={2} dot={{ r: 3 }} />
                </LineChart>
              </ResponsiveContainer>
            )}
            {!chartsLoading && growthSeries.length > 0 && chart === "gain" && (
              <ResponsiveContainer width="100%" height={CHART_HEIGHT}>
                <BarChart data={gainSeries} margin={{ top: 20 }}>
                  <CartesianGrid {...chartGridProps} />
                  <XAxis dataKey="day" {...chartAxisProps} />
                  <YAxis {...chartAxisProps} unit=" g/d" />
                  <Tooltip
                    contentStyle={chartTooltipContentStyle}
                    formatter={(v: TooltipValueType | undefined, _name, item) => {
                      const { days, gain, start, dayNo, movedIn } = item.payload as (typeof gainSeries)[number];
                      if (start !== undefined) return [`${start} g`, dayNo === 1 ? "Start weight at placement" : "First weighing in this house"];
                      if (movedIn > 0)
                        return [`${movedIn.toLocaleString()} birds moved in since the weighing before — the average changed by mixing, not only growth`, "Held"];
                      return [`${v} g/day · ${gain >= 0 ? "+" : ""}${gain} g over ${days} day${days === 1 ? "" : "s"}`, "Daily gain"];
                    }}
                  />
                  <Bar dataKey="perDay" name="Daily gain (g/day)" fill={SINGLE_SERIES_STROKE} radius={[2, 2, 0, 0]} minPointSize={2}>
                    <LabelList
                      dataKey="label"
                      position="top"
                      className="fill-muted-foreground text-xs tabular-nums"
                    />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
            {!chartsLoading && growthSeries.length > 0 && chart === "fcr" && fcrSeries.length === 0 && (
              <div className="flex items-center justify-center text-sm text-muted-foreground" style={{ height: CHART_HEIGHT }}>
                {restartedAt
                  ? `Birds moved, so this house restarted its count at the day ${restartedAt} weighing. Its FCR shows from the next one.`
                  : "Needs a weighing after Day 1, and feed logged in a unit with a kg conversion."}
              </div>
            )}
            {!chartsLoading && chart === "fcr" && fcrSeries.length > 0 && (
              <ResponsiveContainer width="100%" height={CHART_HEIGHT}>
                <BarChart data={fcrSeries} margin={{ top: 20 }}>
                  <CartesianGrid {...chartGridProps} />
                  <XAxis dataKey="day" {...chartAxisProps} />
                  <YAxis {...chartAxisProps} />
                  <Tooltip
                    contentStyle={chartTooltipContentStyle}
                    labelFormatter={(_l, items) => {
                      const w = items[0]?.payload as (typeof fcrSeries)[number] | undefined;
                      return w ? `Weighed day ${w.dayNo} · feed${house === "all" ? " and cost" : ""} of days ${w.since_day}–${w.dayNo - 1}` : "";
                    }}
                    formatter={(v: TooltipValueType | undefined, _name, item) => {
                      const w = item.payload as (typeof fcrSeries)[number];
                      const cost = w.cost_per_kg === null ? "" : ` · ${formatTk(w.cost_per_kg)} / kg`;
                      return [`${v} (${w.feed_kg?.toLocaleString()} kg feed ÷ ${w.gain_kg?.toLocaleString()} kg gained)${cost}`, "FCR"];
                    }}
                  />
                  <Bar dataKey="fcr" name="FCR" fill={SINGLE_SERIES_STROKE} radius={[2, 2, 0, 0]}>
                    <LabelList dataKey="fcr" position="top" className="fill-muted-foreground text-xs tabular-nums" />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
            {house !== "all" && !chartsLoading && (chart === "fcr" || gainSeries.some((g) => g.movedIn > 0)) && (
              <p className="mt-3 text-xs text-muted-foreground">
                {chart === "fcr"
                  ? "FCR here counts from Day 1, or from where a bird move restarted it (hover a bar for its days). A move counts the birds at the source house's weighing if it was 2 days old or less, else both houses restart at their next weighing."
                  : chart === "gain"
                    ? "A “moved in” bar is held: birds came from another house between those weighings, so the change in average isn't all growth."
                    : null}
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      <DataTable
        columns={columns}
        rows={(data?.results ?? []).slice().sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())}
        rowKey={(w) => w.id}
        isLoading={isLoading}
        error={listError}
        onRetry={refetchList}
        noun="weight samples"
        empty={{
          icon: Scale,
          title: "No weight samples logged for this batch",
          description: "Log a sample to start the growth curve.",
          action: batch.status === "RUNNING" ? { label: "Log weight", onClick: () => setFormOpen(true) } : undefined,
        }}
        footer={data && data.total > data.results.length ? `Showing the latest ${data.results.length} of ${data.total} samples.` : undefined}
      />

      <WeightFormDialog open={formOpen} onOpenChange={setFormOpen} batch={batch} />
    </div>
  );
}
