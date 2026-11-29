import { useUrlState } from "@/lib/use-url-state";
import { useState } from "react";
import { PaginationBar } from "@/components/shared/pagination-bar";
import { usePaging } from "@/lib/use-paging";
import { useNavigate } from "react-router";
import { CreditCard, Plus, Receipt } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DataTable, type Column } from "@/components/shared/data-table";
import { StatusBadge } from "@/components/shared/status-badge";
import { usePageTitle } from "@/components/layout/use-page-title";
import { useGetData, type Paginated, useAllRows } from "@/lib/api";
import { formatTk, humanizeEnum, formatDate } from "@/lib/utils";
import { paymentStatus } from "@/pages/sales/types";
import type { Purchase } from "@/pages/purchases/types";
import type { LookupRow } from "@/pages/settings/lookup-types";
import type { Supplier } from "@/pages/suppliers/types";
import { PaymentCreateDialog } from "@/pages/payments/payment-create-dialog";
import { ReorderSuggestionsPanel } from "@/pages/purchases/reorder-suggestions-panel";
import { PurchasesAnalyticsSection } from "@/pages/purchases/purchases-analytics-section";
import { useOutstanding } from "@/pages/sales/use-outstanding";

export function PurchasesListPage() {
  usePageTitle("Purchases");
  const navigate = useNavigate();
  const [paymentPurchaseId, setPaymentPurchaseId] = useState<string | null>(null);
  const [supplierFilter, setSupplierFilter] = useUrlState<string>("supplier", "ALL");
  const [categoryFilter, setCategoryFilter] = useUrlState<string>("category", "ALL");
  const [dateFrom, setDateFrom] = useUrlState("from", "");
  const [dateTo, setDateTo] = useUrlState("to", "");

  const query = new URLSearchParams();
  if (supplierFilter !== "ALL") query.set("supplier_id", supplierFilter);
  if (categoryFilter !== "ALL") query.set("item_category", categoryFilter);
  if (dateFrom) query.set("date_from", dateFrom);
  if (dateTo) query.set("date_to", dateTo + "T23:59:59.999Z");
  // Server-paged: these lists grow forever, and a 100-row cap hid everything older.
  const paging = usePaging(String(query));
  query.set("page", String(paging.page));
  query.set("limit", String(paging.pageSize));
  const { data, isLoading, error: listError, refetch: refetchList } = useGetData<Paginated<Purchase>>(`/purchases?${query}`, [
    "purchases",
    supplierFilter,
    categoryFilter,
    dateFrom,
    dateTo,
    paging.page,
    paging.pageSize,
  ]);

  // Purchase's own `supplier` relation has no name (see types.ts) — look it up separately.
  const { data: suppliers } = useAllRows<Supplier>("/suppliers");
  const supplierName = (id: string | null) => suppliers?.results.find((s) => s.id === id)?.profile.name ?? "—";
  const { data: categories } = useAllRows<LookupRow>("/item-categories?active=true");
  const { trueAmounts } = useOutstanding("PURCHASE");

  const purchases = data?.results ?? [];

  const columns: Column<Purchase>[] = [
    { key: "date", header: "Date", render: (p) => formatDate(p.purchase_date) },
    { key: "supplier", header: "Supplier", render: (p) => supplierName(p.supplier_id) },
    { key: "invoice", header: "Invoice", render: (p) => p.invoice_no ?? "—" },
    { key: "items", header: "Lines", render: (p) => p.items.length, numeric: true },
    { key: "total", header: "Total", render: (p) => formatTk(p.total_amount), numeric: true },
    {
      key: "due",
      header: "Due",
      render: (p) => formatTk(trueAmounts(p.id, p.paid_amount, p.due_amount).due),
      numeric: true,
    },
    {
      key: "payment_status",
      header: "Payment",
      render: (p) => {
        const amounts = trueAmounts(p.id, p.paid_amount, p.due_amount);
        const status = paymentStatus(amounts.paid, amounts.due);
        return <StatusBadge tone={status.tone} label={status.label} />;
      },
    },
    {
      key: "actions",
      header: "",
      render: (p) => (
        <div className="flex justify-end">
          <Button
            variant="ghost"
            size="icon-sm"
            // Nothing left to pay: the action is there but switched off, so the column still lines up.
            disabled={parseFloat(trueAmounts(p.id, p.paid_amount, p.due_amount).due) <= 0}
            aria-label={
              parseFloat(trueAmounts(p.id, p.paid_amount, p.due_amount).due) <= 0
                ? "Fully paid, nothing to record"
                : "Record payment"
            }
            title={
              parseFloat(trueAmounts(p.id, p.paid_amount, p.due_amount).due) <= 0 ? "Fully paid" : "Record payment"
            }
            onClick={(e) => {
              e.stopPropagation();
              setPaymentPurchaseId(p.id);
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
      <ReorderSuggestionsPanel />

      <PurchasesAnalyticsSection />

      <div className="flex items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Select value={supplierFilter} onValueChange={(v) => setSupplierFilter(v ?? "ALL")}>
            <SelectTrigger className="w-40">
              <SelectValue>
                {(v: string) =>
                  v && v !== "ALL"
                    ? (suppliers?.results.find((s) => s.id === v)?.profile.name ?? "Supplier")
                    : "All suppliers"
                }
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All suppliers</SelectItem>
              {(suppliers?.results ?? []).map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {s.profile.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={categoryFilter} onValueChange={(v) => setCategoryFilter(v ?? "ALL")}>
            <SelectTrigger className="w-40">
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
          <Input
            type="date"
            className="w-40"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            aria-label="From date"
          />
          <Input
            type="date"
            className="w-40"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            aria-label="To date"
          />
        </div>
        <Button onClick={() => navigate("/purchases/new")}>
          <Plus />
          Record purchase
        </Button>
      </div>

      <DataTable
        columns={columns}
        rows={purchases}
        paginate={false}
        rowKey={(p) => p.id}
        isLoading={isLoading}
        error={listError}
        onRetry={refetchList}
        filtered={supplierFilter !== "ALL" || categoryFilter !== "ALL" || dateFrom !== "" || dateTo !== ""}
        onClearFilters={() => { setSupplierFilter("ALL"); setCategoryFilter("ALL"); setDateFrom(""); setDateTo(""); }}
        noun="purchases"
        onRowClick={(p) => navigate(`/purchases/${p.id}`)}
        empty={{
          icon: Receipt,
          title: "No purchases recorded yet",
          description: "Record your first purchase from a supplier.",
          action: { label: "Record purchase", onClick: () => navigate("/purchases/new") },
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
        open={paymentPurchaseId !== null}
        onOpenChange={(open) => !open && setPaymentPurchaseId(null)}
        defaultRefType="PURCHASE"
        defaultRefId={paymentPurchaseId ?? undefined}
      />
    </div>
  );
}
