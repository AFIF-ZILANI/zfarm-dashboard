import { LoadError } from "@/components/shared/load-error";
import { TruncatedText } from "@/components/shared/truncated-text";
import { useState } from "react";
import { useNavigate, useParams } from "react-router";
import { ArrowLeft, Ban, CreditCard, Printer, Receipt, Tag, TrendingUp, Undo2 } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { DataTable, type Column } from "@/components/shared/data-table";
import { KPICard } from "@/components/shared/kpi-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { usePageTitle } from "@/components/layout/use-page-title";
import { useGetData, useAllRows } from "@/lib/api";
import { formatDate, formatDateTime, formatTk } from "@/lib/utils";
import type { SaleDetail, SoldBottle } from "@/pages/sales/types";
import { saleStatus } from "@/pages/sales/sale-status";
import { saleHistory } from "@/pages/sales/sale-history";
import { printSaleReceipt } from "@/pages/sales/sale-receipt";
import { SALE_KIND_LABEL } from "@/pages/sales/sale-kinds";
import { CancelSaleDialog } from "@/pages/sales/cancel-sale-dialog";
import { ReturnSaleDialog } from "@/pages/sales/return-sale-dialog";
import { SetPricesDialog } from "@/pages/sales/set-prices-dialog";
import { leftToReturn } from "@/pages/sales/return-math";
import { PastePackCode } from "@/pages/sales/paste-pack-code";
import { NO_COST, saleProfit } from "@/pages/sales/sale-profit";
import type { Customer } from "@/pages/customers/types";
import { recordPaymentPath } from "@/pages/payments/payment-path";
import { useFormatStock } from "@/pages/inventory/use-format-stock";
import { useUnitLabel } from "@/pages/inventory/use-unit-label";

export function SaleDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [returning, setReturning] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [pricing, setPricing] = useState(false);

  const { data: sale, isLoading, isError, error, refetch } = useGetData<SaleDetail>(`/sales/${id}`, ["sales", id]);
  usePageTitle(sale ? `Sale · ${formatDate(sale.sale_date)}` : "Sale");

  // Sale's own `customer` relation has no name (see types.ts) — look it up separately.
  const { data: customers } = useAllRows<Customer>("/customers");
  const customerName = customers?.results.find((c) => c.id === sale?.customer_id)?.profile.name;

  const fmt = useFormatStock();
  const unitLabel = useUnitLabel();
  const coded = sale?.kind === "CODED";
  const anyReturned = !!sale?.items.some((l) => Number(l.returned_quantity) > 0);
  // A line's quantity in words: QR lines count packs (the unit only names the pack), the rest convert to the item's unit.
  const qtyText = (l: SaleDetail["items"][number], q: string) =>
    coded ? `${Number(q)} ${l.unit ? unitLabel(l.unit).toLowerCase() : "packs"}` : fmt.entered(q, l.unit ?? l.item.unit, l.item.id);
  const columns: Column<SaleDetail["items"][number]>[] = [
    { key: "item", header: "Item", render: (l) => <TruncatedText text={l.item.name} className="max-w-48" /> },
    {
      key: "quantity",
      header: "Quantity",
      render: (l) => qtyText(l, l.quantity),
      numeric: true,
    },
    ...(coded
      ? [
          {
            key: "scanned",
            header: "Scanned",
            // Packs that came back are no longer owed a scan.
            render: (l: SaleDetail["items"][number]) => `${l.scanned} of ${Number(l.quantity) - Number(l.returned_quantity)}`,
            numeric: true,
          },
        ]
      : []),
    ...(anyReturned
      ? [
          {
            key: "returned",
            header: "Returned",
            render: (l: SaleDetail["items"][number]) =>
              Number(l.returned_quantity) === 0
                ? ""
                : coded
                  ? Number(l.returned_quantity)
                  : fmt.entered(l.returned_quantity, l.unit ?? l.item.unit, l.item.id),
            numeric: true,
          },
        ]
      : []),
    {
      key: "unit_price",
      header: "Unit price",
      render: (l) => (l.price_pending ? <span className="text-amber-700 dark:text-amber-400">Price later</span> : formatTk(l.unit_price)),
      numeric: true,
    },
    {
      key: "total",
      header: "Total",
      render: (l) => (l.price_pending ? <span className="text-muted-foreground">—</span> : formatTk(l.total_price)),
      numeric: true,
    },
    {
      key: "cost",
      header: "Cost",
      render: (l) => (l.cost_total === null ? NO_COST : formatTk(l.cost_total)),
      numeric: true,
    },
  ];
  const bottleColumns: Column<SoldBottle>[] = [
    { key: "code", header: "Code", render: (b) => <span className="tabular-nums">…{b.id.slice(-7)}</span> },
    {
      key: "item",
      header: "Item",
      render: (b) => sale?.items.find((l) => l.id === b.line_id)?.item.name ?? "",
    },
    { key: "size", header: "Size", render: (b) => `${Number(b.size)} ${unitLabel(b.unit).toLowerCase()}`, numeric: true },
    { key: "lot", header: "Bought", render: (b) => formatDate(b.lot_date) },
    { key: "by", header: "Scanned by", render: (b) => b.sold_by ?? "" },
    { key: "when", header: "When", render: (b) => formatDate(b.sold_at), sortValue: (b) => b.sold_at },
  ];

  if (isLoading) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  // `!sale` without an error is a 404 body -- the same dead end as isError, so
  // both land here. The old `isLoading || !sale` guard showed a skeleton forever.
  if (isError || !sale) {
    return (
      <LoadError
        what="this sale"
        error={error}
        onRetry={refetch}
        back={{ label: "Back to sales", onClick: () => navigate("/sales/regular") }}
      />
    );
  }

  const toScan = sale.items.reduce((sum, l) => sum + Math.max(0, leftToReturn(l) - l.scanned), 0);
  const cancelled = sale.status === "CANCELLED";
  // Worth what is left after returns: the revenue less what came back, over the quantity still out.
  const { profit, hint: profitHint } = saleProfit(
    { kind: sale.kind, total: Number(sale.total) - Number(sale.returned_total) },
    sale.items.map((l) => ({ ...l, quantity: String(leftToReturn(l)) })),
  );
  const returned = Number(sale.returned_total) > 0;
  const nothingLeft = sale.items.every((l) => leftToReturn(l) <= 0);
  const noDueWord = Number(sale.returned_total) >= Number(sale.total) ? "Nothing due" : "Fully paid";
  const history = saleHistory(sale, { quantity: qtyText });
  const pricePending = sale.price_pending;
  const unpriced = sale.items.filter((l) => l.price_pending).length;

  return (
    <div className="flex flex-col gap-6">
      <Button variant="ghost" size="sm" className="w-fit" onClick={() => navigate("/sales/regular")}>
        <ArrowLeft />
        Back to sales
      </Button>

      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-3">
          <div>
            <CardTitle className="text-xl">Sale · {formatDate(sale.sale_date)}</CardTitle>
            <p className="text-sm text-muted-foreground">{customerName ?? "No customer on file"}</p>
            <p className="text-sm text-muted-foreground">
              {SALE_KIND_LABEL[sale.kind]}
              {sale.warehouse ? ` from ${sale.warehouse.name}` : ""}
            </p>
          </div>
          <div className="flex flex-wrap justify-end gap-1">
            {saleStatus(sale).map((chip) => (
              <StatusBadge key={chip.label} tone={chip.tone} label={chip.label} />
            ))}
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <div className="flex flex-wrap gap-2">
            {pricePending && (
              <Button size="sm" onClick={() => setPricing(true)}>
                <Tag />
                Set prices
              </Button>
            )}
            {!cancelled && !pricePending && (
              <Button
                variant="outline"
                size="sm"
                disabled={parseFloat(sale.due) <= 0}
                title={parseFloat(sale.due) <= 0 ? noDueWord : undefined}
                onClick={() => navigate(recordPaymentPath("SALE", sale.id))}
              >
                <CreditCard />
                {parseFloat(sale.due) <= 0 ? noDueWord : "Record payment"}
              </Button>
            )}
            {!cancelled && !nothingLeft && (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={pricePending}
                  title={pricePending ? "Set the prices first: a return gives back what the items sold for" : undefined}
                  onClick={() => setReturning(true)}
                >
                  <Undo2 />
                  Return items
                </Button>
                <Button variant="destructive" size="sm" onClick={() => setCancelling(true)}>
                  <Ban />
                  Cancel sale
                </Button>
              </>
            )}
            <Button variant="outline" size="sm" onClick={() => printSaleReceipt(sale, { customer: customerName ?? null, quantity: qtyText })}>
              <Printer />
              Print receipt
            </Button>
          </div>
          {!cancelled && !pricePending && (
            <p className="text-xs text-muted-foreground">
              A sale can't be edited. If items came back, use Return items; if it was a mistake, Cancel the sale.
            </p>
          )}
        </CardContent>
      </Card>

      {cancelled && (
        <Alert title={`Cancelled — ${sale.cancel_reason ?? "no reason given"}`}>
          {sale.cancelled_at ? `Cancelled on ${formatDate(sale.cancelled_at)}. ` : ""}Everything came back to stock and nothing more can be recorded on it.
        </Alert>
      )}

      {pricePending && (
        <Alert title={`Waiting for prices: ${unpriced} ${unpriced === 1 ? "line" : "lines"}`}>
          The stock has left. The total below covers the priced lines only. Money taken with this sale is the
          customer's advance, and it is used on the sale as soon as you set its prices.
        </Alert>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KPICard
          label="Total"
          money={sale.total}
          icon={Receipt}
          hint={returned ? `${formatTk(sale.returned_total)} returned` : undefined}
        />
        <KPICard label="Paid" money={sale.paid} icon={Receipt} />
        <KPICard label="Due" money={sale.due} icon={Receipt} />
        <KPICard
          label="Gross profit"
          money={profit}
          icon={TrendingUp}
          tone={profit !== null && profit < 0 ? "critical" : undefined}
          hint={profitHint}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Line items</CardTitle>
        </CardHeader>
        <CardContent>
          <DataTable
            columns={columns}
            rows={sale.items}
            rowKey={(l) => l.id}
            empty={{ icon: Receipt, title: "No line items" }}
          />
          {(sale.discount_type || sale.items.some((l) => l.discount_type)) && (
            <p className="mt-3 text-sm text-muted-foreground tabular-nums">
              Line totals are after their own discounts.
              {sale.discount_type &&
                ` Overall discount ${sale.discount_type === "PERCENT" ? `${Number(sale.discount_value)}%` : formatTk(sale.discount_value ?? 0)}: −${formatTk(
                  sale.items.reduce((sum, l) => sum + Number(l.total_price), 0) - Number(sale.total)
                )}.`}
            </p>
          )}
          {returned && (
            <p className="mt-3 text-sm text-muted-foreground tabular-nums">
              Returned so far: {formatTk(sale.returned_total)} credited to this sale.
            </p>
          )}
          {coded && toScan > 0 && (
            <p className="mt-3 text-sm text-muted-foreground">
              {toScan} {toScan === 1 ? "pack" : "packs"} still to scan, on the phone or by pasting each code below.
            </p>
          )}
          {coded && toScan > 0 && !cancelled && <PastePackCode saleId={sale.id} />}
        </CardContent>
      </Card>

      {coded && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Scanned packs</CardTitle>
          </CardHeader>
          <CardContent>
            <DataTable
              columns={bottleColumns}
              rows={sale.bottles}
              rowKey={(b) => b.id}
              empty={{
                icon: Receipt,
                title: "No packs scanned yet",
                description: "A manager scans each pack on the phone as it leaves, or paste its code above.",
              }}
            />
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">History</CardTitle>
        </CardHeader>
        <CardContent>
          <ol className="divide-y">
            {history.map((e) => (
              <li key={e.key} className="flex items-start justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <p className="text-sm font-medium">{e.title}</p>
                  {e.detail && <p className="text-xs break-words text-muted-foreground">{e.detail}</p>}
                  <p className="text-xs text-muted-foreground tabular-nums">{e.timed ? formatDateTime(e.when) : formatDate(e.when)}</p>
                </div>
                {e.amount && <span className="shrink-0 text-sm tabular-nums">{e.amount}</span>}
              </li>
            ))}
          </ol>
        </CardContent>
      </Card>

      <ReturnSaleDialog sale={sale} open={returning} onOpenChange={setReturning} />
      <CancelSaleDialog sale={sale} open={cancelling} onOpenChange={setCancelling} />
      <SetPricesDialog sale={sale} open={pricing} onOpenChange={setPricing} quantity={qtyText} />
    </div>
  );
}
