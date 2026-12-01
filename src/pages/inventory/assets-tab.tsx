import { useState } from "react";
import { AlertTriangle, Boxes, CheckCircle2, HandCoins, Plus, Receipt, Wallet } from "lucide-react";
import { DataTable, type Column } from "@/components/shared/data-table";
import { KPICard } from "@/components/shared/kpi-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { ASSET_STATUS_TONE } from "@/components/shared/status-tone";
import { Button } from "@/components/ui/button";
import { useAllRows } from "@/lib/api";
import { formatTk, humanizeEnum } from "@/lib/utils";
import { AssetCreateDialog } from "@/pages/inventory/asset-create-dialog";
import { AssetDetailSheet } from "@/pages/inventory/asset-detail-sheet";
import { assetWhere, chargedPct, months, monthsUsed } from "@/pages/inventory/asset-utils";
import type { Asset } from "@/pages/inventory/types";

const STATUS_ORDER = { ACTIVE: 0, RETIRED: 1, DISPOSED: 2 } as const;

/** An active asset fixed in no house is charged to no batch (its days are idle cost): worth flagging. */
const isIdle = (a: Asset) => a.status === "ACTIVE" && !a.farm_wide && !a.house;

export function ChargeProgress({ asset }: { asset: Asset }) {
  const pct = chargedPct(asset);
  return (
    <div className="flex min-w-36 flex-col gap-1">
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
        <div className={`h-full rounded-full ${asset.book.paid_off ? "bg-success" : "bg-primary"}`} style={{ width: `${pct}%` }} />
      </div>
      <span className="text-xs text-muted-foreground tabular-nums">
        {monthsUsed(asset)} of {months(asset.useful_life_months)}
      </span>
    </div>
  );
}

export function AssetsTab() {
  const [createOpen, setCreateOpen] = useState(false);
  const [selectedAssetId, setSelectedAssetId] = useState<string | null>(null);
  const { data, isLoading, error: listError, refetch: refetchList } = useAllRows<Asset>("/assets");
  const assets = [...(data?.results ?? [])].sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status]);

  const active = assets.filter((a) => a.status === "ACTIVE");
  const paidOff = active.filter((a) => a.book.paid_off).length;
  const totalCost = active.reduce((sum, a) => sum + parseFloat(a.purchase_cost), 0);
  const charged = active.reduce((sum, a) => sum + parseFloat(a.book.charged), 0);
  const remaining = active.reduce((sum, a) => sum + parseFloat(a.book.remaining), 0);
  const idle = active.filter(isIdle).length;
  const idleCost = active.reduce((sum, a) => sum + parseFloat(a.book.idle), 0);

  const columns: Column<Asset>[] = [
    {
      key: "name",
      header: "Asset",
      render: (a) => (
        <div className="flex flex-col">
          <span className="font-medium">{a.name}</span>
          {a.stock_unit?.purchase_item?.item.name && a.stock_unit.purchase_item.item.name !== a.name && (
            <span className="text-xs text-muted-foreground">{a.stock_unit.purchase_item.item.name}</span>
          )}
        </div>
      ),
    },
    {
      key: "where",
      header: "Charged to",
      render: (a) =>
        isIdle(a) ? (
          <span className="inline-flex items-center gap-1 text-warning" title="In the warehouse, so its days go to idle cost. Move it to a house or mark it whole-farm.">
            <AlertTriangle className="size-3.5" />
            In warehouse
          </span>
        ) : (
          <span className={a.farm_wide ? "font-medium" : undefined}>{assetWhere(a)}</span>
        ),
    },
    {
      key: "per_month",
      header: "Per month",
      numeric: true,
      render: (a) =>
        a.status !== "ACTIVE" ? (
          <span className="text-muted-foreground">—</span>
        ) : a.book.paid_off ? (
          <span className="text-success">Paid off</span>
        ) : (
          <div className="flex flex-col items-end">
            <span>{formatTk(a.book.per_month)}</span>
            {a.farm_wide && <span className="text-xs text-muted-foreground">split across batches</span>}
          </div>
        ),
    },
    { key: "progress", header: "Life used", render: (a) => <ChargeProgress asset={a} /> },
    {
      key: "remaining",
      header: "Left to charge",
      numeric: true,
      render: (a) =>
        a.status === "DISPOSED" ? (
          <span className="text-muted-foreground" title="Written off to Finance when disposed">
            —
          </span>
        ) : (
          formatTk(a.book.remaining)
        ),
    },
    {
      key: "status",
      header: "Status",
      render: (a) => <StatusBadge tone={ASSET_STATUS_TONE[a.status]} label={humanizeEnum(a.status)} />,
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="max-w-2xl text-sm text-muted-foreground">
          Equipment is charged by the day over its life in months. When a batch closes it pays for its own days
          and for up to 30 empty days before it arrived (cleaning, getting ready). Longer closures and time in the
          warehouse go to Finance as idle cost.
        </p>
        <Button onClick={() => setCreateOpen(true)}>
          <Plus />
          Add asset
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KPICard
          label="Active assets"
          value={active.length}
          hint={paidOff > 0 ? `${paidOff} paid off` : "in use now"}
          icon={CheckCircle2}
          isLoading={isLoading}
          isError={!!listError}
        />
        <KPICard label="Equipment cost" money={totalCost} hint="of active assets" icon={Receipt} isLoading={isLoading} isError={!!listError} />
        <KPICard
          label="Charged so far"
          money={charged}
          hint={idleCost > 0 ? `incl. ${formatTk(idleCost)} idle` : "to batches"}
          icon={HandCoins}
          isLoading={isLoading}
          isError={!!listError}
        />
        <KPICard
          label="Left to charge"
          money={remaining}
          hint={idle > 0 ? `${idle} not in any house` : "over the months ahead"}
          tone={idle > 0 ? "warning" : undefined}
          icon={Wallet}
          isLoading={isLoading}
          isError={!!listError}
        />
      </div>

      <DataTable
        columns={columns}
        rows={assets}
        totalCount={data?.total}
        rowKey={(a) => a.id}
        isLoading={isLoading}
        error={listError}
        onRetry={refetchList}
        noun="assets"
        onRowClick={(a) => setSelectedAssetId(a.id)}
        empty={{
          icon: Boxes,
          title: "No assets yet",
          description:
            "Buy the equipment as a QR-tracked item, scan its label to link it, move it to its house, then register it here.",
          action: { label: "Add asset", onClick: () => setCreateOpen(true) },
        }}
      />

      <AssetCreateDialog open={createOpen} onOpenChange={setCreateOpen} />
      <AssetDetailSheet assetId={selectedAssetId} onOpenChange={(open) => !open && setSelectedAssetId(null)} />
    </div>
  );
}
