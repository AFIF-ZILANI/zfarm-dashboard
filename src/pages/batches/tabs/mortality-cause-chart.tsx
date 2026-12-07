import { useState } from "react";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  CATEGORICAL_COLORS,
  chartTooltipContentStyle,
  OTHER_COLOR,
} from "@/pages/analytics/chart-theme";
import {
  MORTALITY_CAUSE_LABEL,
  type MortalityCause,
  type MortalityLog,
} from "@/pages/batches/types";

// Fixed slice order and colour per cause, so a cause sits in the same spot on every house tab.
// The four causes worth acting on get the four validated hues; the two that say "nothing to act on" are grey.
// ponytail: orange/yellow are only told apart well when not touching; the legend list carries identity.
const CAUSES: {
  key: MortalityCause | "UNKNOWN";
  label: string;
  color: string;
}[] = [
  {
    key: "DISEASE",
    label: MORTALITY_CAUSE_LABEL.DISEASE,
    color: CATEGORICAL_COLORS[1]!,
  },
  {
    key: "WEAKNESS",
    label: MORTALITY_CAUSE_LABEL.WEAKNESS,
    color: CATEGORICAL_COLORS[0]!,
  },
  {
    key: "INJURY",
    label: MORTALITY_CAUSE_LABEL.INJURY,
    color: CATEGORICAL_COLORS[2]!,
  },
  {
    key: "ACCIDENT",
    label: MORTALITY_CAUSE_LABEL.ACCIDENT,
    color: CATEGORICAL_COLORS[3]!,
  },
  { key: "NATURAL", label: MORTALITY_CAUSE_LABEL.NATURAL, color: OTHER_COLOR },
  { key: "UNKNOWN", label: "Unknown", color: "var(--color-chart-1)" },
];

type Slice = (typeof CAUSES)[number] & { died: number };

const ALL = "all";

export function MortalityCauseChart({
  logs,
  houses,
}: {
  logs: MortalityLog[];
  houses: { id: string; name: string }[];
}) {
  const [house, setHouse] = useState(ALL);
  const shown = house === ALL ? logs : logs.filter((l) => l.house_id === house);

  const slices: Slice[] = CAUSES.map((c) => ({
    ...c,
    died: shown
      .filter((l) => (l.suspected_cause ?? "UNKNOWN") === c.key)
      .reduce((s, l) => s + l.count_died, 0),
  })).filter((s) => s.died > 0);
  const total = slices.reduce((s, x) => s + x.died, 0);
  const pct = (v: number) => `${((v / total) * 100).toFixed(0)}%`;
  const diedIn = (id: string) =>
    logs.filter((l) => l.house_id === id).reduce((s, l) => s + l.count_died, 0);

  return (
    <Card className="h-full">
      <CardHeader className="flex flex-col gap-3">
        <CardTitle className="text-sm font-medium text-muted-foreground">
          Causes of death
        </CardTitle>
        {houses.length > 1 && (
          <Tabs
            value={house}
            onValueChange={(v) => setHouse(v as string)}
            className="w-full"
          >
            <TabsList className="flex-wrap justify-start group-data-horizontal/tabs:h-auto">
              <TabsTrigger value={ALL} className="h-7 flex-none">
                All houses{" "}
                <span className="text-xs text-muted-foreground tabular-nums">
                  {logs.reduce((s, l) => s + l.count_died, 0)}
                </span>
              </TabsTrigger>
              {houses.map((h) => (
                <TabsTrigger key={h.id} value={h.id} className="h-7 flex-none">
                  {h.name}{" "}
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {diedIn(h.id)}
                  </span>
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        )}
      </CardHeader>
      <CardContent>
        {total === 0 ? (
          <div className="flex h-40 items-center justify-center text-sm text-muted-foreground">
            No deaths logged in this house.
          </div>
        ) : (
          <div className="flex flex-col items-center gap-4 sm:flex-row lg:flex-col xl:flex-row">
            <div className="relative size-40 shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={slices}
                    dataKey="died"
                    nameKey="label"
                    innerRadius="62%"
                    outerRadius="100%"
                    paddingAngle={1}
                    startAngle={90}
                    endAngle={-270}
                    stroke="var(--color-card)"
                    strokeWidth={2}
                    isAnimationActive={false}
                  >
                    {slices.map((x) => (
                      <Cell key={x.key} fill={x.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={chartTooltipContentStyle}
                    formatter={(_v, _name, entry) => {
                      const x = entry.payload as Slice;
                      return [
                        `${x.died.toLocaleString()} birds · ${pct(x.died)}`,
                        x.label,
                      ];
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-lg font-semibold tabular-nums">
                  {total.toLocaleString()}
                </span>
                <span className="text-xs text-muted-foreground">died</span>
              </div>
            </div>
            <ul className="flex w-full min-w-0 flex-col gap-2">
              {slices.map((x) => (
                <li key={x.key} className="flex items-center gap-2 text-sm">
                  <span
                    className="size-2.5 shrink-0 rounded-full"
                    style={{ background: x.color }}
                  />
                  <span className="min-w-0 flex-1 truncate">{x.label}</span>
                  <span className="shrink-0 tabular-nums">
                    {x.died.toLocaleString()}
                  </span>
                  <span className="w-9 shrink-0 text-right text-xs text-muted-foreground tabular-nums">
                    {pct(x.died)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
