import { useState } from "react";
import { BatchReadOnly } from "@/pages/batches/batch-read-only";
import { ArrowLeftRight, ArrowRight, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DataTable, type Column } from "@/components/shared/data-table";
import { SectionHeader } from "@/components/shared/section-header";
import { useAllRows } from "@/lib/api";
import { formatDate } from "@/lib/utils";
import type { Batch, BatchHouseAllocation } from "@/pages/batches/types";
import { MoveBirdsDialog } from "@/pages/batches/tabs/move-birds-dialog";

const REASON_LABEL: Record<BatchHouseAllocation["reason"], string> = {
  INITIAL: "First placement",
  TRANSFER: "Move",
  ADJUSTMENT: "Count correction",
};

export function AllocationsTab({ batch }: { batch: Batch }) {
  const [formOpen, setFormOpen] = useState(false);
  const canMove = batch.status === "RUNNING" && batch.houseBalances.some((b) => b.quantity > 0);

  const { data, isLoading, error: listError, refetch: refetchList } = useAllRows<BatchHouseAllocation>(`/batch-house-allocations?batch_id=${batch.id}`);

  // Every house this batch has ever touched appears in houseBalances (docs/PRD.md §6.2 notes) — enough for id -> name lookup here.
  const houseName = (id: string | null) => (id ? (batch.houseBalances.find((b) => b.house_id === id)?.house.name ?? "Another house") : "Outside");

  const columns: Column<BatchHouseAllocation>[] = [
    {
      key: "date",
      header: "Date",
      render: (a) => formatDate(a.occurred_at),
      sortValue: (a) => a.occurred_at,
    },
    {
      key: "movement",
      header: "Movement",
      render: (a) =>
        a.reason === "INITIAL" ? (
          houseName(a.to_house_id)
        ) : (
          <span className="inline-flex items-center gap-2">
            <span className={a.from_house_id ? undefined : "text-muted-foreground"}>{houseName(a.from_house_id)}</span>
            <ArrowRight className="size-3 shrink-0 text-muted-foreground" />
            <span className={a.to_house_id ? undefined : "text-muted-foreground"}>{houseName(a.to_house_id)}</span>
          </span>
      ),
    },
    { key: "quantity", header: "Birds", render: (a) => a.quantity.toLocaleString(), numeric: true, sortValue: (a) => a.quantity },
    { key: "reason", header: "Reason", render: (a) => REASON_LABEL[a.reason], sortValue: (a) => a.reason },
  ];

  return (
    <div className="flex flex-col gap-3">
      <SectionHeader title="House moves" description="Where this batch was placed, and every move between houses since.">
        {canMove ? (
          <Button size="sm" onClick={() => setFormOpen(true)}>
            <Plus />
            Move birds
          </Button>
        ) : (
          batch.status !== "RUNNING" && <BatchReadOnly status={batch.status} />
        )}
      </SectionHeader>

      <DataTable
        columns={columns}
        rows={(data?.results ?? []).slice().sort((a, b) => new Date(b.occurred_at).getTime() - new Date(a.occurred_at).getTime())}
        rowKey={(a) => a.id}
        isLoading={isLoading}
        error={listError}
        onRetry={refetchList}
        noun="house moves"
        empty={{
          icon: ArrowLeftRight,
          title: "No moves yet",
          description: "Move birds between houses to see the history here.",
          action: canMove ? { label: "Move birds", onClick: () => setFormOpen(true) } : undefined,
        }}
        footer={data && data.total > data.results.length ? `Showing the latest ${data.results.length} of ${data.total} moves.` : undefined}
      />

      <MoveBirdsDialog open={formOpen} onOpenChange={setFormOpen} batch={batch} />
    </div>
  );
}
