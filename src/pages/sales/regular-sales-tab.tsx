import { useUrlState } from "@/lib/use-url-state";
import { useState } from "react";
import { PaginationBar } from "@/components/shared/pagination-bar";
import { usePaging } from "@/lib/use-paging";
import { useNavigate } from "react-router";
import { CreditCard, Plus, Receipt, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DataTable, type Column } from "@/components/shared/data-table";
import { DateRangeFilter } from "@/pages/sales/date-range-filter";
import { KPICard } from "@/components/shared/kpi-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { useGetData, type Paginated, useAllRows } from "@/lib/api";
import { formatDate, formatTk, humanizeEnum } from "@/lib/utils";
import { paymentStatus, type Sale, type SaleKind, type SalesSummary } from "@/pages/sales/types";
import { SALE_KIND_LABEL, scanLabel } from "@/pages/sales/sale-kinds";
import type { Customer } from "@/pages/customers/types";
import type { LookupRow } from "@/pages/settings/lookup-types";
import { PaymentCreateDialog } from "@/pages/payments/payment-create-dialog";
import { useOutstanding } from "@/pages/sales/use-outstanding";

export function RegularSalesTab() {
  const navigate = useNavigate();
  const [paymentSaleId, setPaymentSaleId] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useUrlState<string>("category", "ALL");
  const [kindFilter, setKindFilter] = useUrlState<SaleKind | "ALL">("kind", "ALL");
  const [dateFrom, setDateFrom] = useUrlState("from", "");
  const [dateTo, setDateTo] = useUrlState("to", "");

  const query = new URLSearchParams();
  if (categoryFilter !== "ALL") query.set("item_category", categoryFilter);
  if (kindFilter !== "ALL") query.set("kind", kindFilter);
  if (dateFrom) query.set("date_from", dateFrom);
  if (dateTo) query.set("date_to", dateTo + "T23:59:59.999Z");
  // Server-paged: these lists grow forever, and a 100-row cap hid everything older.
  const paging = usePaging(String(query));
  query.set("page", String(paging.page));
  query.set("limit", String(paging.pageSize));
  const { data, isLoading, error: listError, refetch: refetchList } = useGetData<Paginated<Sale>>(`/sales?${query}`, [
    "sales",
    kindFilter,
    categoryFilter,
    dateFrom,
    dateTo,
    paging.page,
    paging.pageSize,
  ]);

  // KPI counts always reflect the unfiltered full set, not the currently-filtered view --
  // fetched separately so applying a filter doesn't make the tiles change (same pattern as
  // Stock Ledger). Server-side because the list endpoint caps at 100 rows and these must
  // count every sale -- summing a page of results made the revenue tile disagree with the
  // count tile beside it.
  const {
    data: summary,
    isLoading: summaryLoading,
    isError: summaryError,
  } = useGetData<SalesSummary>("/sales/summary", ["sales", "summary"]);

  // Sale's own `customer` relation has no name (see types.ts) — look it up separately.
  const { data: customers } = useAllRows<Customer>("/customers");
  const customerName = (id: string | null) => customers?.results.find((c) => c.id === id)?.profile.name ?? "—";
  const { data: categories } = useAllRows<LookupRow>("/item-categories?active=true");
  const { trueAmounts } = useOutstanding("SALE");

  const sales = data?.results ?? [];

  const columns: Column<Sale>[] = [
    {
      key: "date",
      header: "Date",
      render: (s) => formatDate(s.sale_date),
      sortValue: (s) => s.sale_date,
    },
    {
      key: "customer",
      header: "Customer",
      render: (s) => customerName(s.customer_id),
      sortValue: (s) => customerName(s.customer_id),
    },
    {
      key: "kind",
      header: "Type",
      render: (s) => SALE_KIND_LABEL[s.kind],
      sortValue: (s) => SALE_KIND_LABEL[s.kind],
    },
    {
      key: "items",
      header: "Lines",
      render: (s) => s.items.length,
      numeric: true,
      sortValue: (s) => s.items.length,
    },
    {
      key: "total",
      header: "Total",
      render: (s) => formatTk(s.total),
      numeric: true,
      sortValue: (s) => parseFloat(s.total),
    },
    {
      key: "due",
      header: "Due",
      render: (s) => formatTk(trueAmounts(s.id, s.paid_amount, s.due_amount).due),
      numeric: true,
      sortValue: (s) => parseFloat(trueAmounts(s.id, s.paid_amount, s.due_amount).due),
    },
    {
      key: "payment_status",
      header: "Payment",
      render: (s) => {
        const amounts = trueAmounts(s.id, s.paid_amount, s.due_amount);
        const status = paymentStatus(amounts.paid, amounts.due);
        return <StatusBadge tone={status.tone} label={status.label} />;
      },
    },
    {
      key: "scan",
      header: "Bottles",
      render: (s) => {
        const scan = scanLabel(s.scan ?? null);
        return scan ? <StatusBadge tone={scan.tone} label={scan.label} /> : null;
      },
    },
    {
      key: "actions",
      header: "",
      render: (s) => (
        <div className="flex justify-end">
          <Button
            variant="ghost"
            size="icon-sm"
            // Nothing left to pay: the action is there but switched off, so the column still lines up.
            disabled={parseFloat(trueAmounts(s.id, s.paid_amount, s.due_amount).due) <= 0}
            aria-label={
              parseFloat(trueAmounts(s.id, s.paid_amount, s.due_amount).due) <= 0
                ? "Fully paid, nothing to record"
                : "Record payment"
            }
            title={
              parseFloat(trueAmounts(s.id, s.paid_amount, s.due_amount).due) <= 0 ? "Fully paid" : "Record payment"
            }
            onClick={(e) => {
              e.stopPropagation();
              setPaymentSaleId(s.id);
            }}
          >
            <CreditCard />
          </Button>
        </div>
      ),
      className: "text-right",
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
        <KPICard
          label="Total sales"
          value={summary?.count ?? 0}
          icon={Receipt}
          isLoading={summaryLoading}
          isError={summaryError}
        />
        <KPICard
          label="Total revenue"
          money={summary?.total_revenue ?? 0}
          icon={Wallet}
          isLoading={summaryLoading}
          isError={summaryError}
        />
        <KPICard
          label="Outstanding due"
          money={summary?.total_due ?? 0}
          icon={Receipt}
          isLoading={summaryLoading}
          isError={summaryError}
        />
      </div>

      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className="flex flex-wrap items-end gap-2">
          <div className="flex flex-col gap-1">
            <Label htmlFor="kind_filter" className="text-xs text-muted-foreground">
              Type
            </Label>
            <Select value={kindFilter} onValueChange={(v) => setKindFilter((v as SaleKind | "ALL") ?? "ALL")}>
              <SelectTrigger id="kind_filter" className="w-36">
                <SelectValue>{(v: string) => (v && v !== "ALL" ? SALE_KIND_LABEL[v as SaleKind] : "All types")}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All types</SelectItem>
                {(Object.keys(SALE_KIND_LABEL) as SaleKind[]).map((k) => (
                  <SelectItem key={k} value={k}>
                    {SALE_KIND_LABEL[k]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="category_filter" className="text-xs text-muted-foreground">
              Category
            </Label>
            <Select value={categoryFilter} onValueChange={(v) => setCategoryFilter(v ?? "ALL")}>
              <SelectTrigger id="category_filter" className="w-40">
                <SelectValue>
                  {(v: string) =>
                    v && v !== "ALL"
                      ? (categories?.results.find((cat) => cat.code === v)?.label ?? humanizeEnum(v))
                      : "All categories"
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All categories</SelectItem>
                {(categories?.results ?? []).map((category) => (
                  <SelectItem key={category.code} value={category.code}>
                    {category.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <DateRangeFilter from={dateFrom} to={dateTo} onFromChange={setDateFrom} onToChange={setDateTo} />
        </div>
        <Button onClick={() => navigate("/sales/new")}>
          <Plus />
          Record sale
        </Button>
      </div>

      <DataTable
        columns={columns}
        rows={sales}
        paginate={false}
        rowKey={(s) => s.id}
        isLoading={isLoading}
        error={listError}
        onRetry={refetchList}
        filtered={categoryFilter !== "ALL" || kindFilter !== "ALL" || dateFrom !== "" || dateTo !== ""}
        onClearFilters={() => { setCategoryFilter("ALL"); setKindFilter("ALL"); setDateFrom(""); setDateTo(""); }}
        noun="sales"
        onRowClick={(s) => navigate(`/sales/${s.id}`)}
        footer={
          data && data.total > sales.length
            ? `Showing the ${sales.length} most recent of ${data.total} sales. Narrow the date range to see older ones.`
            : undefined
        }
        empty={{
          icon: Receipt,
          title: "No sales recorded yet",
          description: "Record your first sale to a customer.",
          action: { label: "Record sale", onClick: () => navigate("/sales/new") },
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

      <PaymentCreateDialog
        open={paymentSaleId !== null}
        onOpenChange={(open) => !open && setPaymentSaleId(null)}
        defaultRefType="SALE"
        defaultRefId={paymentSaleId ?? undefined}
      />
    </div>
  );
}
