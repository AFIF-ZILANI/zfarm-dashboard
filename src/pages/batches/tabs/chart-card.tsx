import type { ReactElement, ReactNode } from "react";
import { ResponsiveContainer } from "recharts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { CHART_HEIGHT } from "@/pages/analytics/chart-theme";

/** A titled chart, or a line saying why there is nothing to draw. */
export function ChartCard({
  title,
  description,
  empty,
  action,
  children,
}: {
  title: string;
  description?: string;
  empty: string | null;
  action?: ReactNode;
  children: ReactElement;
}) {
  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-1">
          <CardTitle className="text-sm font-medium text-muted-foreground">{title}</CardTitle>
          {description && <CardDescription className="text-xs">{description}</CardDescription>}
        </div>
        {action}
      </CardHeader>
      <CardContent>
        {empty ? (
          <div className="flex items-center justify-center text-center text-sm text-muted-foreground" style={{ height: CHART_HEIGHT }}>
            {empty}
          </div>
        ) : (
          <ResponsiveContainer width="100%" height={CHART_HEIGHT}>
            {children}
          </ResponsiveContainer>
        )}
      </CardContent>
    </Card>
  );
}
