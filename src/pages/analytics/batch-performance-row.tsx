import { useNavigate } from "react-router";
import { TableCell, TableRow } from "@/components/ui/table";
import { StatusBadge } from "@/components/shared/status-badge";
import { formatTk, formatDate } from "@/lib/utils";
import type { Batch } from "@/pages/batches/types";
import type { BatchPerformance } from "@/pages/analytics/types";
import { snapshotNote } from "@/pages/analytics/farm-kpis";

function isOverdue(p: BatchPerformance) {
  return p.expected_selling_date !== null && p.actual_end_date === null && new Date(p.expected_selling_date).getTime() < Date.now();
}

export function BatchPerformanceRow({ batch, performance }: { batch: Batch; performance: BatchPerformance }) {
  const navigate = useNavigate();
  const mortalityPercent = (performance.cumulative_mortality_rate * 100).toFixed(1);
  const mortalityTone =
    performance.cumulative_mortality_rate > 0.05
      ? "critical"
      : performance.cumulative_mortality_rate > 0.02
        ? "warning"
        : "success";

  return (
    <TableRow className="cursor-pointer" onClick={() => navigate(`/batches/${batch.id}`)}>
      <TableCell className="font-medium">{batch.batch_code}</TableCell>
      <TableCell className="text-right tabular-nums">{performance.age_days}d</TableCell>
      <TableCell className="text-right tabular-nums">
        {performance.live_count} / {performance.initial_chick_count}
      </TableCell>
      <TableCell className="text-right">
        <StatusBadge tone={mortalityTone} label={`${mortalityPercent}%`} />
      </TableCell>
      <TableCell className="text-right tabular-nums">
        {performance.latest_average_weight_grams !== null ? `${Math.round(performance.latest_average_weight_grams).toLocaleString()} g` : "—"}
      </TableCell>
      <TableCell className="text-right tabular-nums" title={performance.fcr === null ? undefined : snapshotNote(performance.snapshot_day)}>
        {performance.fcr !== null ? performance.fcr.toFixed(2) : "—"}
      </TableCell>
      <TableCell className="text-right tabular-nums" title={performance.cost_per_kg === null ? undefined : snapshotNote(performance.snapshot_day)}>
        {performance.cost_per_kg !== null ? formatTk(performance.cost_per_kg) : "—"}
      </TableCell>
      <TableCell>
        <span className="flex items-center gap-2">
          {performance.expected_selling_date ? formatDate(performance.expected_selling_date) : "—"}
          {isOverdue(performance) && <StatusBadge tone="warning" label="Overdue" />}
        </span>
      </TableCell>
    </TableRow>
  );
}
