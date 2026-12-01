import { useState } from "react";
import { toast } from "sonner";
import { History, Pencil, Trash2 } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/shared/status-badge";
import { ASSET_STATUS_TONE } from "@/components/shared/status-tone";
import { DataTable, type Column } from "@/components/shared/data-table";
import { useGetData, usePatchData, useDelete } from "@/lib/api";
import { useConfirm } from "@/components/shared/confirm-dialog";
import { formatTk, humanizeEnum, formatDate } from "@/lib/utils";
import { assetWhere, chargedPct, months, monthsUsed } from "@/pages/inventory/asset-utils";
import { AssetEditDialog } from "@/pages/inventory/asset-edit-dialog";
import type { Asset, AssetDepreciation, AssetStatus } from "@/pages/inventory/types";

type AssetDetailSheetProps = {
  assetId: string | null;
  onOpenChange: (open: boolean) => void;
};

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-xs text-muted-foreground">{label}</p>
      <div className="mt-0.5">{children}</div>
    </div>
  );
}

/** One sentence on what it costs from here, in each state the asset can be in. */
function nextChargeText(a: Asset): string {
  if (a.status === "DISPOSED") {
    const wrote = parseFloat(a.book.remaining);
    return wrote > 0
      ? `Disposed with ${formatTk(wrote)} of its cost not yet charged.`
      : "Disposed after it was fully paid off.";
  }
  if (a.status === "RETIRED")
    return "Retired: no batch pays for it while it's put away. If you reactivate it, that time counts as idle cost.";
  if (a.book.paid_off) return "Paid off. Batches using it pay nothing now.";
  const rate = `About ${formatTk(a.book.per_month)} a month.`;
  if (a.farm_wide)
    return `${rate} Each day is split across the batches running. Days with none go to the next batch to start (up to 30), longer closures to idle cost.`;
  if (!a.house) return `${rate} It isn't in a house, so its days go to idle cost until it's moved to one.`;
  return `${rate} A batch in ${a.house.name} pays for its days there and up to 30 empty days before it arrived; longer closures are idle cost.`;
}

export function AssetDetailSheet({ assetId, onOpenChange }: AssetDetailSheetProps) {
  const [editOpen, setEditOpen] = useState(false);
  const { data: asset, isLoading } = useGetData<Asset>(`/assets/${assetId}`, ["assets", assetId ?? ""], {
    enabled: !!assetId,
  });

  const setStatus = usePatchData<Asset, { status: AssetStatus }>(() => `/assets/${assetId}/status`, ["assets"]);
  const remove = useDelete<null, void>(`/assets/${assetId}`, ["assets"]);
  const { confirm, confirmDialog } = useConfirm();

  const name = asset?.name ?? "this asset";
  const remaining = asset ? parseFloat(asset.book.remaining) : 0;
  // Only while nothing has been charged: past that it carries cost history and the server refuses.
  const deletable = (asset?.depreciations?.length ?? 0) === 0;

  const changeStatus = (status: AssetStatus, done: string) =>
    setStatus.mutate(
      { status },
      {
        onSuccess: () => toast.success(done),
        onError: (error) => toast.error("Couldn't change the status", { description: error.message }),
      }
    );

  const handleRetire = async () => {
    const ok = await confirm({
      title: `Retire ${name}?`,
      description:
        "No batch pays for it while it's put away, and nothing is written off. If you reactivate it, the time it was put away counts as idle cost, since it still aged.",
      confirmLabel: "Retire",
    });
    if (ok) changeStatus("RETIRED", `${name} retired`);
  };

  const handleDispose = async () => {
    const ok = await confirm({
      title: `Dispose of ${name}?`,
      description:
        remaining > 0
          ? `${formatTk(remaining)} hasn't been charged to any batch yet. It will be written off to Finance as an equipment write-off, on no batch. This can't be undone.${
              deletable ? " Added it by mistake? Cancel and use Delete instead." : ""
            }`
          : "It's fully paid off, so nothing is written off. This can't be undone.",
      confirmLabel: "Dispose",
      destructive: true,
    });
    if (ok)
      changeStatus(
        "DISPOSED",
        remaining > 0 ? `${name} disposed. ${formatTk(remaining)} written off to Finance` : `${name} disposed`
      );
  };

  const handleDelete = async () => {
    const ok = await confirm({
      title: `Delete ${name}?`,
      description:
        "Use this only for an asset registered by mistake. It removes the registration so the QR code can be registered again. The equipment and its stock history stay.",
      confirmLabel: "Delete",
      destructive: true,
    });
    if (!ok) return;
    remove.mutate(undefined, {
      onSuccess: () => {
        toast.success(`${name} deleted`);
        onOpenChange(false);
      },
      onError: (error) => toast.error("Couldn't delete the asset", { description: error.message }),
    });
  };

  const depreciationColumns: Column<AssetDepreciation>[] = [
    {
      key: "batch",
      header: "Batch",
      render: (d) =>
        d.batch_id === null ? (
          <span className="text-muted-foreground" title="Days no batch used it: a farm-level cost">
            Idle (no batch)
          </span>
        ) : (
          (d.batch?.batch_code ?? "—")
        ),
    },
    { key: "days", header: "Days", numeric: true, render: (d: AssetDepreciation) => `${Math.round(parseFloat(d.days) * 10) / 10}` },
    { key: "amount", header: "Charged", render: (d) => formatTk(d.amount), numeric: true },
    { key: "computed_at", header: "On", render: (d) => formatDate(d.computed_at) },
  ];

  const busy = setStatus.isPending || remove.isPending;
  const idle = asset?.status === "ACTIVE" && !asset.farm_wide && !asset.house;

  return (
    <Sheet open={!!assetId} onOpenChange={onOpenChange}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
        {!asset ? (
          <div className="flex flex-col gap-3 p-4">
            {isLoading && (
              <>
                <Skeleton className="h-6 w-40" />
                <Skeleton className="h-4 w-56" />
                <Skeleton className="h-24 w-full" />
              </>
            )}
          </div>
        ) : (
          <>
            <SheetHeader>
              <SheetTitle>{asset.name}</SheetTitle>
              <SheetDescription>
                {asset.stock_unit?.purchase_item?.item.name ?? "Equipment"} ·{" "}
                <span className="font-mono text-xs">{asset.stock_unit?.id.slice(0, 8)}</span>
              </SheetDescription>
            </SheetHeader>

            <div className="flex flex-col gap-5 px-4">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge tone={ASSET_STATUS_TONE[asset.status]} label={humanizeEnum(asset.status)} />
                {asset.book.paid_off && <StatusBadge tone="success" label="Paid off" />}
                {asset.farm_wide && <StatusBadge tone="info" label="Whole farm" />}
              </div>

              {idle && (
                <Alert tone="warning" title="Its days are going to idle cost">
                  It&apos;s in the warehouse, not a house, so no batch pays for it. Move it to its house on the phone, or
                  edit it and mark it whole farm.
                </Alert>
              )}

              <div className="rounded-lg border p-4">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="text-2xl font-semibold tabular-nums">{formatTk(asset.book.charged)}</p>
                  <p className="text-sm text-muted-foreground tabular-nums">of {formatTk(asset.purchase_cost)} charged</p>
                </div>
                <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
                  <div
                    className={`h-full rounded-full ${asset.book.paid_off ? "bg-success" : "bg-primary"}`}
                    style={{ width: `${chargedPct(asset)}%` }}
                  />
                </div>
                <div className="mt-2 flex justify-between text-xs text-muted-foreground tabular-nums">
                  <span>
                    {monthsUsed(asset)} of {months(asset.useful_life_months)} used
                  </span>
                  <span>
                    {formatTk(asset.book.remaining)} {asset.status === "DISPOSED" ? "not charged" : "left"}
                  </span>
                </div>
                <p className="mt-3 border-t pt-3 text-sm">{nextChargeText(asset)}</p>
              </div>

              <div className="grid grid-cols-2 gap-4 text-sm">
                <Fact label="Cost">{formatTk(asset.purchase_cost)}</Fact>
                <Fact label="Bought on">{formatDate(asset.purchase_date)}</Fact>
                <Fact label="Expected life">{months(asset.useful_life_months)}</Fact>
                <Fact label="Charged to">{assetWhere(asset)}</Fact>
              </div>

              <div>
                <p className="mb-2 text-xs font-medium text-muted-foreground uppercase">
                  Charges{parseFloat(asset.book.idle) > 0 && ` · ${formatTk(asset.book.idle)} idle`}
                </p>
                <DataTable
                  columns={depreciationColumns}
                  rows={asset.depreciations ?? []}
                  rowKey={(d) => d.id}
                  empty={{
                    icon: History,
                    title: asset.status === "DISPOSED" ? "Never charged to a batch" : "Not charged yet",
                    description:
                      asset.status === "DISPOSED"
                        ? "It was disposed before any batch closed."
                        : asset.farm_wide
                          ? "Its days are charged when batches close."
                          : "Its days are charged when batches close: to the batch in its house, or as idle cost for long closures.",
                  }}
                />
              </div>
            </div>

            {asset.status !== "DISPOSED" && (
              <SheetFooter className="flex-row flex-wrap justify-end gap-2">
                {deletable && (
                  <Button variant="ghost" className="mr-auto" onClick={() => void handleDelete()} disabled={busy}>
                    <Trash2 />
                    Delete
                  </Button>
                )}
                <Button variant="outline" onClick={() => setEditOpen(true)} disabled={busy}>
                  <Pencil />
                  Edit
                </Button>
                {asset.status === "ACTIVE" ? (
                  <Button variant="outline" onClick={() => void handleRetire()} disabled={busy}>
                    Retire
                  </Button>
                ) : (
                  <Button variant="outline" onClick={() => changeStatus("ACTIVE", `${name} is active again`)} disabled={busy}>
                    Reactivate
                  </Button>
                )}
                <Button variant="destructive" onClick={() => void handleDispose()} disabled={busy}>
                  Dispose
                </Button>
              </SheetFooter>
            )}
            <AssetEditDialog asset={asset} open={editOpen} onOpenChange={setEditOpen} />
          </>
        )}
        {confirmDialog}
      </SheetContent>
    </Sheet>
  );
}
