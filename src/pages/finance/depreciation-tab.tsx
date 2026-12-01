import { useUrlState } from "@/lib/use-url-state";
import { PaginationBar } from "@/components/shared/pagination-bar";
import { usePaging } from "@/lib/use-paging";
import { Link } from "react-router";
import { TrendingDown, Wrench } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { KPICard } from "@/components/shared/kpi-card";
import { StatusBadge } from "@/components/shared/status-badge";
import type { Asset } from "@/pages/inventory/types";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DataTable, type Column } from "@/components/shared/data-table";
import { useGetData, type Paginated, useAllRows } from "@/lib/api";
import { cn, formatDate, formatTk, humanizeEnum } from "@/lib/utils";
import type { Batch } from "@/pages/batches/types";
import type { AssetDepreciation, FinanceAsset } from "@/pages/finance/types";

// Read-only — rows are only ever written by BatchService.close()'s
// depreciation trigger, never posted from the UI (asset-depreciation.service.ts).
export function DepreciationTab() {
  const [assetId, setAssetId] = useUrlState("asset", "ALL");
  const [batchId, setBatchId] = useUrlState("batch", "ALL");

  const query = new URLSearchParams();
  if (assetId !== "ALL") query.set("asset_id", assetId);
  if (batchId !== "ALL") query.set("batch_id", batchId);

  // Server-paged: these lists grow forever, and a 100-row cap hid everything older.

  const paging = usePaging(String(query));

  query.set("page", String(paging.page));

  query.set("limit", String(paging.pageSize));

  const { data, isLoading, error: listError, refetch: refetchList } = useGetData<Paginated<AssetDepreciation>>(`/asset-depreciations?${query}`, [
    "asset-depreciations",
    assetId,
    batchId,
    paging.page,
    paging.pageSize,
  ]);
  const { data: batches } = useAllRows<Batch>("/batches");
  const { data: assets } = useAllRows<FinanceAsset>("/assets");
  const batchCode = (id: string) => batches?.results.find((b) => b.id === id)?.batch_code ?? "—";

  const depreciations = data?.results ?? [];

  const columns: Column<AssetDepreciation>[] = [
    { key: "date", header: "Computed", render: (d) => formatDate(d.computed_at) },
    { key: "asset", header: "Asset", render: (d) => d.asset.name },
    {
      key: "batch",
      header: "Batch",
      render: (d) =>
        d.batch_id === null ? <span className="text-muted-foreground">Idle (no batch)</span> : (d.batch?.batch_code ?? batchCode(d.batch_id)),
    },
    { key: "purchase_cost", header: "Purchase cost", render: (d) => formatTk(d.asset.purchase_cost), numeric: true },
    // A farm-wide day shared by n batches counts 1/n.
    { key: "days", header: "Days", render: (d) => `${Math.round(parseFloat(d.days) * 10) / 10}`, numeric: true },
    { key: "amount", header: "Amount", render: (d) => formatTk(d.amount), numeric: true },
  ];

  return (
    <div className="flex flex-col gap-6">
      <AssetRegister />
      <h3 className="-mb-2 text-base font-semibold">Depreciation by batch</h3>
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="depreciation-asset-filter">Asset</Label>
          <Select value={assetId} onValueChange={(v) => setAssetId(v ?? "ALL")}>
            <SelectTrigger id="depreciation-asset-filter" className="w-48">
              <SelectValue>
                {(v: string) => (v === "ALL" ? "All assets" : assets?.results.find((a) => a.id === v)?.name ?? "—")}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All assets</SelectItem>
              {(assets?.results ?? []).map((a) => (
                <SelectItem key={a.id} value={a.id}>
                  {a.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="depreciation-batch-filter">Batch</Label>
          <Select value={batchId} onValueChange={(v) => setBatchId(v ?? "ALL")}>
            <SelectTrigger id="depreciation-batch-filter" className="w-40">
              <SelectValue>
                {(v: string) => (v === "ALL" ? "All batches" : batches?.results.find((b) => b.id === v)?.batch_code ?? "—")}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All batches</SelectItem>
              {(batches?.results ?? []).map((b) => (
                <SelectItem key={b.id} value={b.id}>
                  {b.batch_code}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {(assetId !== "ALL" || batchId !== "ALL") && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setAssetId("ALL");
              setBatchId("ALL");
            }}
          >
            Clear filters
          </Button>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        Rows are written automatically when a batch closes: one per asset for the batch&apos;s days, plus an idle row
        for days no batch used it. Nothing to
        record here.
      </p>
      <DataTable
        columns={columns}
        rows={depreciations}
        paginate={false}
        rowKey={(d) => d.id}
        isLoading={isLoading}
        error={listError}
        onRetry={refetchList}
        filtered={assetId !== "ALL" || batchId !== "ALL"}
        onClearFilters={() => { setAssetId("ALL"); setBatchId("ALL"); }}
        noun="depreciation"
        empty={{
          icon: TrendingDown,
          title: "No depreciation recorded yet",
          description: "Rows appear here once assets exist and a batch closes.",
        }}
      />

      {data && (
        <PaginationBar
          page={data.page}
          pageSize={paging.pageSize}
          total={data.total}
          totalPages={data.totalPages}
          onPageChange={paging.setPage}
          onPageSizeChange={paging.setPageSize}
        />
      )}
    </div>
    </div>
  );
}

const ASSET_TONE = { ACTIVE: "success", RETIRED: "neutral", DISPOSED: "neutral" } as const;

/** Each piece of equipment: what it cost, how much of it the batches have used up, and what's left. */
function AssetRegister() {
  const { data, isLoading, error: listError, refetch: refetchList } = useAllRows<Asset>("/assets");
  // Figures come from the server's book: life in months, charged by the day (batches + idle days).
  const rows = (data?.results ?? []).map((a) => ({
    ...a,
    cost: parseFloat(a.purchase_cost),
    used: parseFloat(a.book.charged),
    left: parseFloat(a.book.remaining),
    usedMonths: parseFloat(a.book.used_months),
  }));
  const totals = rows.reduce((t, r) => ({ cost: t.cost + r.cost, used: t.used + r.used, idle: t.idle + parseFloat(r.book.idle), left: t.left + (r.status === "ACTIVE" ? r.left : 0) }), { cost: 0, used: 0, idle: 0, left: 0 });

  const columns: Column<(typeof rows)[number]>[] = [
    {
      key: "name",
      header: "Asset",
      render: (a) => (
        <span className="flex flex-col">
          <span className="font-medium">{a.name}</span>
          <span className="text-xs text-muted-foreground">Bought {formatDate(a.purchase_date)}</span>
        </span>
      ),
      sortValue: (a) => a.name,
    },
    { key: "status", header: "Status", render: (a) => <StatusBadge tone={ASSET_TONE[a.status]} label={humanizeEnum(a.status)} /> },
    { key: "cost", header: "Cost", render: (a) => formatTk(a.cost), numeric: true, sortValue: (a) => a.cost },
    {
      key: "life",
      header: "Life used",
      render: (a) => (
        <span className="flex flex-col items-end gap-1">
          <span>
            {a.usedMonths} of {a.useful_life_months} mo
          </span>
          <span className="h-1.5 w-20 rounded-full bg-muted" aria-hidden>
            <span className="block h-full rounded-full bg-foreground/70" style={{ width: `${Math.min(100, (a.usedMonths / a.useful_life_months) * 100)}%` }} />
          </span>
        </span>
      ),
      numeric: true,
      sortValue: (a) => a.usedMonths / a.useful_life_months,
    },
    { key: "used", header: "Charged so far", render: (a) => formatTk(a.used), numeric: true, sortValue: (a) => a.used },
    {
      key: "left",
      header: "Left to charge",
      render: (a) =>
        a.status === "DISPOSED" ? (
          <span className="text-muted-foreground" title="Written off to Finance when disposed">—</span>
        ) : (
          <span className={cn("font-medium", a.status !== "ACTIVE" && "text-muted-foreground")}>{formatTk(a.left)}</span>
        ),
      numeric: true,
      sortValue: (a) => a.left,
    },
    {
      key: "per_month",
      header: "Per month",
      render: (a) =>
        a.status !== "ACTIVE" ? (
          <span className="text-muted-foreground">—</span>
        ) : a.book.paid_off ? (
          <span className="text-success">Paid off</span>
        ) : (
          formatTk(a.book.per_month)
        ),
      numeric: true,
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-3">
        <KPICard label="Equipment cost" money={totals.cost} icon={Wrench} isLoading={isLoading} isError={!!listError} hint={`${rows.length} asset${rows.length === 1 ? "" : "s"}`} />
        <KPICard label="Charged so far" money={totals.used} icon={TrendingDown} isLoading={isLoading} isError={!!listError} hint={totals.idle > 0 ? `incl. ${formatTk(totals.idle)} idle cost` : "To batches, at batch close"} />
        <KPICard label="Left to charge" money={totals.left} icon={Wrench} isLoading={isLoading} isError={!!listError} hint="Active assets only" />
      </div>
      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-3">
          <div>
            <CardTitle className="text-base">Asset register</CardTitle>
            <CardDescription>
              Charged by the day over each asset&apos;s life in months, when batches close: a batch pays for its days
              and up to 30 empty days before it arrived; longer closures and warehouse time are idle cost. Paid-off
              equipment costs nothing.
            </CardDescription>
          </div>
          <Link to="/inventory?tab=assets" className="text-xs font-medium text-primary underline-offset-4 hover:underline">
            Manage assets
          </Link>
        </CardHeader>
        <CardContent>
          <DataTable
            columns={columns}
            rows={rows}
            rowKey={(a) => a.id}
            isLoading={isLoading}
            error={listError}
            onRetry={refetchList}
            noun="assets"
            empty={{ icon: Wrench, title: "No assets registered", description: "Register equipment from Inventory, Assets." }}
          />
        </CardContent>
      </Card>
    </div>
  );
}
