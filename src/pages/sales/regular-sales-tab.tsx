import { useUrlState } from "@/lib/use-url-state";
import { PaginationBar } from "@/components/shared/pagination-bar";
import { usePaging } from "@/lib/use-paging";
import { useNavigate } from "react-router";
import { CreditCard, Plus, Receipt, TrendingUp, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DataTable, type Column } from "@/components/shared/data-table";
import { DateRangeFilter } from "@/pages/sales/date-range-filter";
import { KPICard } from "@/components/shared/kpi-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { useGetData, type Paginated, useAllRows } from "@/lib/api";
import { formatDate, formatTk, humanizeEnum } from "@/lib/utils";
import type { RegularSalesSummary, Sale, SaleKind } from "@/pages/sales/types";
import { SALE_STATUS_FILTERS, saleStatus, type SaleStatusFilter } from "@/pages/sales/sale-status";
import { costUnknownHint } from "@/pages/sales/sale-profit";
import { SALE_KIND_LABEL, scanLabel } from "@/pages/sales/sale-kinds";
import type { Customer } from "@/pages/customers/types";
import type { LookupRow } from "@/pages/settings/lookup-types";
import { recordPaymentPath } from "@/pages/payments/payment-path";

export function RegularSalesTab() {
  const navigate = useNavigate();
  const [categoryFilter, setCategoryFilter] = useUrlState<string>("category", "ALL");
  const [kindFilter, setKindFilter] = useUrlState<SaleKind | "ALL">("kind", "ALL");
  const [statusFilter, setStatusFilter] = useUrlState<SaleStatusFilter | "ALL">("status", "ALL");
  const [customerFilter, setCustomerFilter] = useUrlState<string>("customer", "ALL");
  const [dateFrom, setDateFrom] = useUrlState("from", "");
  const [dateTo, setDateTo] = useUrlState("to", "");

  const query = new URLSearchParams();
  if (categoryFilter !== "ALL") query.set("item_category", categoryFilter);
  if (kindFilter !== "ALL") query.set("kind", kindFilter);
  if (statusFilter !== "ALL") query.set("status", statusFilter);
  if (customerFilter !== "ALL") query.set("customer_id", customerFilter);
  if (dateFrom) query.set("date_from", dateFrom);
  if (dateTo) query.set("date_to", dateTo + "T23:59:59.999Z");
  // Server-paged: these lists grow forever, and a 100-row cap hid everything older.
  const paging = usePaging(String(query));
  query.set("page", String(paging.page));
  query.set("limit", String(paging.pageSize));
  const { data, isLoading, error: listError, refetch: refetchList } = useGetData<Paginated<Sale>>(`/sales?${query}`, [
    "sales",
    kindFilter,
    statusFilter,
    customerFilter,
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
  } = useGetData<RegularSalesSummary>("/sales/summary", ["sales", "summary"]);

  // Sale's own `customer` relation has no name (see types.ts) — look it up separately.
  const { data: customers } = useAllRows<Customer>("/customers");
  const customerName = (id: string | null) => customers?.results.find((c) => c.id === id)?.profile.name ?? "—";
  const { data: categories } = useAllRows<LookupRow>("/item-categories?active=true");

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
      // A price-later sale's total is only its priced lines: not a figure to read as the bill.
      render: (s) => (s.price_pending ? "—" : formatTk(s.total)),
      numeric: true,
      sortValue: (s) => parseFloat(s.total),
    },
    {
      key: "due",
      header: "Due",
      render: (s) => (s.price_pending ? "—" : formatTk(s.due)),
      numeric: true,
      sortValue: (s) => parseFloat(s.due),
    },
    {
      key: "status",
      header: "Status",
      render: (s) => (
        <div className="flex flex-wrap gap-1">
          {saleStatus(s).map((chip) => (
            <StatusBadge key={chip.label} tone={chip.tone} label={chip.label} />
          ))}
        </div>
      ),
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
            disabled={parseFloat(s.due) <= 0 || s.price_pending}
            aria-label={parseFloat(s.due) <= 0 ? "Nothing due, nothing to record" : "Record payment"}
            title={parseFloat(s.due) <= 0 ? "Nothing due" : "Record payment"}
            onClick={(e) => {
              e.stopPropagation();
              navigate(recordPaymentPath("SALE", s.id));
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
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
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
          label="Gross profit"
          money={summary?.gross_profit}
          icon={TrendingUp}
          tone={Number(summary?.gross_profit) < 0 ? "critical" : undefined}
          hint={costUnknownHint(summary?.cost_unknown_count ?? 0)}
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
          <div className="flex flex-col gap-1">
            <Label htmlFor="status_filter" className="text-xs text-muted-foreground">
              Status
            </Label>
            <Select value={statusFilter} onValueChange={(v) => setStatusFilter((v as SaleStatusFilter | "ALL") ?? "ALL")}>
              <SelectTrigger id="status_filter" className="w-40">
                <SelectValue>
                  {(v: string) => (v && v !== "ALL" ? (SALE_STATUS_FILTERS.find((f) => f.value === v)?.label ?? v) : "All statuses")}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All statuses</SelectItem>
                {SALE_STATUS_FILTERS.map((f) => (
                  <SelectItem key={f.value} value={f.value}>
                    {f.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="customer_filter" className="text-xs text-muted-foreground">
              Customer
            </Label>
            <Select value={customerFilter} onValueChange={(v) => setCustomerFilter(v ?? "ALL")}>
              <SelectTrigger id="customer_filter" className="w-44">
                <SelectValue>{(v: string) => (v && v !== "ALL" ? customerName(v) : "All customers")}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All customers</SelectItem>
                {(customers?.results ?? []).map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.profile.name}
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
        filtered={
          categoryFilter !== "ALL" || kindFilter !== "ALL" || statusFilter !== "ALL" || customerFilter !== "ALL" || dateFrom !== "" || dateTo !== ""
        }
        onClearFilters={() => {
          setCategoryFilter("ALL");
          setKindFilter("ALL");
          setStatusFilter("ALL");
          setCustomerFilter("ALL");
          setDateFrom("");
          setDateTo("");
        }}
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

    </div>
  );
}
