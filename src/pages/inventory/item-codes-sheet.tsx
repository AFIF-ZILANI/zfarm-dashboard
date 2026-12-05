import { useState } from "react";
import { Copy, Printer, QrCode } from "lucide-react";
import { toast } from "sonner";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/shared/status-badge";
import { STOCK_UNIT_STATUS_TONE } from "@/components/shared/status-tone";
import { useAllRows } from "@/lib/api";
import { formatDate, humanizeEnum } from "@/lib/utils";
import type { Item, StockUnit } from "@/pages/inventory/types";
import { CodePrintSheet } from "@/pages/inventory/code-print-sheet";

const copy = (text: string, what: string) =>
  void navigator.clipboard.writeText(text).then(
    () => toast.success(`${what} copied`),
    () => toast.error(`Couldn't copy ${what.toLowerCase()}`)
  );

type Status = StockUnit["status"];

/** Every QR code of one catalog item, across all its purchase lots, with status and where it is.
 *  Click a status chip to narrow the list; copy and print act on what's shown. */
export function ItemCodesSheet({ item, onOpenChange }: { item: Item | null; onOpenChange: (open: boolean) => void }) {
  const [filter, setFilter] = useState<Status | null>(null);
  const [printOpen, setPrintOpen] = useState(false);

  // ponytail: all pages fetched and filtered in memory -- fine for one item's codes at farm scale.
  const { data, isLoading } = useAllRows<StockUnit>(`/stock-units?item_id=${item?.id ?? ""}`, { enabled: !!item });
  const units = data?.results ?? [];
  const shown = filter ? units.filter((u) => u.status === filter) : units;
  const ids = shown.map((u) => u.id);

  const counts = units.reduce<Partial<Record<Status, number>>>(
    (acc, u) => ({ ...acc, [u.status]: (acc[u.status] ?? 0) + 1 }),
    {}
  );

  return (
    <>
      <Sheet
        open={!!item}
        onOpenChange={(open) => {
          if (!open) setFilter(null);
          onOpenChange(open);
        }}
      >
        {item && (
          <SheetContent className="sm:max-w-lg">
            <SheetHeader>
              <SheetTitle>QR codes</SheetTitle>
              <SheetDescription>
                {item.name} · {isLoading ? "…" : `${units.length} ${units.length === 1 ? "code" : "codes"}`}
              </SheetDescription>
            </SheetHeader>

            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  {(Object.keys(counts) as Status[]).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setFilter(filter === s ? null : s)}
                      aria-pressed={filter === s}
                      className={filter && filter !== s ? "opacity-40" : undefined}
                    >
                      <StatusBadge tone={STOCK_UNIT_STATUS_TONE[s]} label={`${counts[s]} ${humanizeEnum(s).toLowerCase()}`} />
                    </button>
                  ))}
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <Button variant="outline" size="sm" disabled={!ids.length} onClick={() => copy(ids.join("\n"), "Codes")}>
                    <Copy />
                    Copy
                  </Button>
                  <Button variant="outline" size="sm" disabled={!ids.length} onClick={() => setPrintOpen(true)}>
                    <Printer />
                    Print
                  </Button>
                </div>
              </div>

              {isLoading ? (
                <Skeleton className="h-32 w-full" />
              ) : units.length === 0 ? (
                <div className="flex flex-col items-center gap-2 rounded-md border border-dashed border-border p-6 text-center">
                  <QrCode className="size-6 text-muted-foreground" />
                  <p className="text-sm">No codes bound to this item yet.</p>
                  <p className="text-xs text-muted-foreground">Codes appear here once printed labels are bound to a purchase of it.</p>
                </div>
              ) : (
                <ul className="flex flex-col divide-y divide-border rounded-md border border-border">
                  {shown.map((u) => (
                    <li key={u.id} className="flex items-center justify-between gap-2 px-3 py-2">
                      <div className="min-w-0">
                        <p className="font-mono text-xs break-all">{u.id}</p>
                        <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                          <StatusBadge tone={STOCK_UNIT_STATUS_TONE[u.status]} label={humanizeEnum(u.status)} />
                          {u.houseAllocations[0]?.house?.name ?? "Warehouse"}
                          {u.purchase_item?.expiration_date && <span>· exp {formatDate(u.purchase_item.expiration_date)}</span>}
                        </p>
                      </div>
                      <Button variant="ghost" size="icon-sm" aria-label="Copy code" onClick={() => copy(u.id, "Code")}>
                        <Copy />
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </SheetContent>
        )}
      </Sheet>
      <CodePrintSheet ids={ids} open={printOpen} onOpenChange={setPrintOpen} />
    </>
  );
}
