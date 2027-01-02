import { farmDayStart, farmToday } from "@/lib/farm-day";
import { useUrlState } from "@/lib/use-url-state";
import { useState } from "react";
import { PaginationBar } from "@/components/shared/pagination-bar";
import { usePaging } from "@/lib/use-paging";
import { TruncatedText } from "@/components/shared/truncated-text";
import { CalendarDays, ChevronDown, Coins, House as HomeIcon, ListTree, Pencil, Plus, QrCode, Tags, Wheat } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { DataTable, type Column } from "@/components/shared/data-table";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { KPICard } from "@/components/shared/kpi-card";
import { useGetData, type Paginated, useAllRows } from "@/lib/api";
import { formatTk, formatDate } from "@/lib/utils";
import type { ConsumptionByCategoryRow } from "@/pages/analytics/types";
import type { Consumption, Item } from "@/pages/inventory/types";
import type { Batch } from "@/pages/batches/types";
import type { House } from "@/pages/houses/types";
import { ConsumptionFormDialog } from "@/pages/inventory/consumption-form-dialog";
import { CodedConsumptionDialog } from "@/pages/inventory/coded-consumption-dialog";
import { formatEntered } from "@/pages/inventory/stock-qty";
import { FixUsageDialog } from "@/pages/inventory/fix-usage-dialog";
import { useCategoryLabel, useUnitLabel } from "@/pages/inventory/use-unit-label";

/** The batch filter's choice for use that belongs to no batch because the owner's home animals had it. */
const HOME = "HOME";

type HomeUse = Record<"this_month" | "last_month", { feed_kg: string; value: string }>;

export function ConsumptionLogTab() {
  const categoryLabel = useCategoryLabel();
  const unitLabel = useUnitLabel();
  const [batchFilter, setBatchFilter] = useUrlState<string>("batch", "ALL");
  const [houseFilter, setHouseFilter] = useUrlState<string>("house", "ALL");
  const [itemFilter, setItemFilter] = useUrlState<string>("item", "ALL");
  const [occurredFrom, setOccurredFrom] = useUrlState("from", "");
  const [occurredTo, setOccurredTo] = useUrlState("to", "");
  const [recordOpen, setRecordOpen] = useState(false);
  const [codedOpen, setCodedOpen] = useState(false);
  const [fixing, setFixing] = useState<Consumption | null>(null);

  const query = new URLSearchParams();
  if (batchFilter === HOME) query.set("for_home", "true");
  else if (batchFilter !== "ALL") query.set("batch_id", batchFilter);
  if (houseFilter !== "ALL") query.set("house_id", houseFilter);
  if (itemFilter !== "ALL") query.set("item_id", itemFilter);
  if (occurredFrom) query.set("occurred_from", farmDayStart(occurredFrom).toISOString());
  // Up to the end of that farm day: the bare date means its midnight, which left the whole "to" day out.
  if (occurredTo) query.set("occurred_to", new Date(farmDayStart(occurredTo, 1).getTime() - 1).toISOString());
  // Server-paged: these lists grow forever, and a 100-row cap hid everything older.
  const paging = usePaging(String(query));
  query.set("page", String(paging.page));
  query.set("limit", String(paging.pageSize));
  const { data, isLoading, error: listError, refetch: refetchList } = useGetData<Paginated<Consumption>>(`/consumptions?${query}`, [
    "consumptions",
    batchFilter,
    houseFilter,
    itemFilter,
    occurredFrom,
    occurredTo,
    paging.page,
    paging.pageSize,
  ]);

  const { data: batches } = useAllRows<Batch>("/batches");
  const { data: houses } = useAllRows<House>("/houses");
  const { data: items } = useAllRows<Item>("/items");

  // KPIs ignore the table filters: lifetime total plus a fixed 30-day window. Draw counts come
  // from the API total (exact), the money from the costed category rollup.
  const monthStart = farmDayStart(farmToday(), -30).toISOString();
  const { data: allConsumptions, isLoading: allLoading } = useGetData<Paginated<Consumption>>(
    "/consumptions?limit=1",
    ["consumptions", "kpi", "all"]
  );
  const { data: monthConsumptions, isLoading: monthLoading } = useGetData<Paginated<Consumption>>(
    `/consumptions?limit=1&occurred_from=${monthStart}`,
    ["consumptions", "kpi", monthStart]
  );
  const { data: byCategory, isLoading: categoryLoading, isError: categoryError } = useGetData<ConsumptionByCategoryRow[]>(
    "/analytics/inventory/consumption-by-category?days=30",
    ["analytics", "inventory-kpi", "consumed", 30]
  );
  const { data: homeUse, isLoading: homeLoading, isError: homeError } = useGetData<HomeUse>(
    "/analytics/inventory/home-use",
    ["analytics", "inventory-kpi", "home-use"]
  );
  const monthValue = (byCategory ?? []).reduce((sum, r) => sum + Number(r.total), 0);
  const topCategory = byCategory?.[0];

  const columns: Column<Consumption>[] = [
    {
      key: "date",
      header: "Date",
      // The farm day it belongs to, the one picked in the form: 01:30 is still the day before.
      render: (c) => formatDate(farmToday(new Date(c.date))),
      sortValue: (c) => new Date(c.date).getTime(),
    },
    {
      key: "item",
      header: "Item",
      render: (c) => (
        <span className="flex items-center gap-2">
          <TruncatedText text={c.item.name} className="max-w-48" />
          {c.fixed_at && (
            <Tooltip>
              <TooltipTrigger render={<Badge variant="outline">Fixed</Badge>} />
              <TooltipContent>
                {c.fixed_by?.name ?? "Someone"}, {formatDate(c.fixed_at)}: {c.fix_reason}
              </TooltipContent>
            </Tooltip>
          )}
        </span>
      ),
      sortValue: (c) => c.item.name,
      exportValue: (c) => c.item.name,
    },
    { key: "quantity", header: "Quantity", render: (c) => formatEntered(c.quantity, c.unit, c.item, unitLabel), numeric: true, sortValue: (c) => Number(c.base_quantity) },
    { key: "house", header: "House", render: (c) => c.house.name },
    { key: "batch", header: "Batch", render: (c) => (c.for_home ? "Home animals" : (c.batch?.batch_code ?? "—")) },
    {
      key: "coded_unit",
      header: "Coded unit",
      render: (c) => (c.stock_unit ? <span className="font-mono text-xs">{c.stock_unit.id.slice(0, 8)}</span> : "—"),
    },
    {
      key: "fix",
      header: "",
      render: (c) => (
        <Button variant="ghost" size="sm" onClick={() => setFixing(c)}>
          <Pencil />
          Fix
        </Button>
      ),
      exportValue: () => null,
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
        <KPICard label="Total draws" value={allConsumptions?.total ?? 0} hint="all time" icon={ListTree} isLoading={allLoading} />
        <KPICard label="Draws (30 days)" value={monthConsumptions?.total ?? 0} icon={CalendarDays} isLoading={monthLoading} />
        <KPICard label="Value consumed" money={monthValue} hint="by the farm, last 30 days, at avg purchase cost" icon={Coins} isLoading={categoryLoading} isError={categoryError} />
        <KPICard label="Avg per day" money={monthValue / 30} hint="consumption value" icon={Wheat} isLoading={categoryLoading} isError={categoryError} />
        <KPICard label="Top category" value={topCategory ? categoryLabel(topCategory.category) : "—"} hint={topCategory ? formatTk(topCategory.total) + ", last 30 days" : "no consumption yet"} icon={Tags} isLoading={categoryLoading} isError={categoryError} />
        <KPICard
          label="Home animals"
          money={Number(homeUse?.this_month.value ?? 0)}
          hint={homeUse && `${Number(homeUse.this_month.feed_kg).toLocaleString()} kg feed this month; last month ${Number(homeUse.last_month.feed_kg).toLocaleString()} kg, ${formatTk(homeUse.last_month.value)}`}
          icon={HomeIcon}
          isLoading={homeLoading}
          isError={homeError}
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Select value={batchFilter} onValueChange={(v) => setBatchFilter(v ?? "ALL")}>
          <SelectTrigger className="w-40">
            <SelectValue>
              {(v: string) =>
                v === HOME ? "Home animals" : v && v !== "ALL" ? batches?.results.find((b) => b.id === v)?.batch_code ?? "Batch" : "All batches"
              }
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All batches</SelectItem>
            <SelectItem value={HOME}>Home animals</SelectItem>
            {(batches?.results ?? []).map((b) => (
              <SelectItem key={b.id} value={b.id}>
                {b.batch_code}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={houseFilter} onValueChange={(v) => setHouseFilter(v ?? "ALL")}>
          <SelectTrigger className="w-40">
            <SelectValue>
              {(v: string) => (v && v !== "ALL" ? houses?.results.find((h) => h.id === v)?.name ?? "House" : "All houses")}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All houses</SelectItem>
            {(houses?.results ?? []).map((h) => (
              <SelectItem key={h.id} value={h.id}>
                {h.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={itemFilter} onValueChange={(v) => setItemFilter(v ?? "ALL")}>
          <SelectTrigger className="w-40">
            <SelectValue>
              {(v: string) => (v && v !== "ALL" ? items?.results.find((i) => i.id === v)?.name ?? "Item" : "All items")}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All items</SelectItem>
            {(items?.results ?? []).map((item) => (
              <SelectItem key={item.id} value={item.id}>
                {item.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Input
          type="date"
          className="w-40"
          value={occurredFrom}
          onChange={(e) => setOccurredFrom(e.target.value)}
          aria-label="From date"
        />
        <Input
          type="date"
          className="w-40"
          value={occurredTo}
          onChange={(e) => setOccurredTo(e.target.value)}
          aria-label="To date"
        />
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button className="ml-auto">
                <Plus />
                Record consumption
                <ChevronDown />
              </Button>
            }
          />
          <DropdownMenuContent align="end" className="w-48">
            <DropdownMenuItem onClick={() => setRecordOpen(true)}>
              <Wheat />
              By quantity
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setCodedOpen(true)}>
              <QrCode />
              By code
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <DataTable
        columns={columns}
        rows={data?.results ?? []}
        paginate={false}
        rowKey={(c) => c.id}
        isLoading={isLoading}
        error={listError}
        onRetry={refetchList}
        filtered={batchFilter !== "ALL" || houseFilter !== "ALL" || itemFilter !== "ALL" || occurredFrom !== "" || occurredTo !== ""}
        onClearFilters={() => { setBatchFilter("ALL"); setHouseFilter("ALL"); setItemFilter("ALL"); setOccurredFrom(""); setOccurredTo(""); }}
        noun="consumption"
        empty={{
          icon: ListTree,
          title: "No consumption recorded yet",
          description: "Feed, medicine, and equipment draws will show up here regardless of where they were recorded.",
          action: { label: "Record consumption", onClick: () => setRecordOpen(true) },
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

      <ConsumptionFormDialog open={recordOpen} onOpenChange={setRecordOpen} />
      <CodedConsumptionDialog open={codedOpen} onOpenChange={setCodedOpen} />
      {fixing && <FixUsageDialog key={fixing.id} consumption={fixing} onClose={() => setFixing(null)} />}
    </div>
  );
}
