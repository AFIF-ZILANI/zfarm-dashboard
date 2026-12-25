import { useState } from "react";
import { useUnsavedGuard } from "@/lib/use-unsaved-guard";
import { UnsavedChangesDialog } from "@/components/shared/unsaved-changes-dialog";
import { Alert } from "@/components/ui/alert";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useNavigate } from "react-router";
import { ArrowLeft, Clock, Loader2, MoreHorizontal, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { NumericInput } from "@/components/utils/NumaricInput";
import { FarmAccountSelect } from "@/components/shared/farm-account-select";
import { useConfirm } from "@/components/shared/confirm-dialog";
import { usePageTitle } from "@/components/layout/use-page-title";
import { apiFetch, useGetData, usePostData, type Paginated, useAllRows } from "@/lib/api";
import { fetchAllPages } from "@/lib/all-pages";
import { DISCOUNT_TYPE_LABELS, discountAmount, lineNet } from "@/lib/discount";
import { cn, formatTk, toCents } from "@/lib/utils";
import { farmToday } from "@/lib/farm-day";
import { useClientKey } from "@/lib/use-client-key";
import { ItemCombobox } from "@/pages/purchases/item-combobox";
import { useFormatStock } from "@/pages/inventory/use-format-stock";
import type { Item, Warehouse } from "@/pages/inventory/types";
import { useUnitLabel } from "@/pages/inventory/use-unit-label";
import type { Batch } from "@/pages/batches/types";
import { owedOf, type CustomerDues } from "@/pages/customers/customer-money-types";
import type { Customer } from "@/pages/customers/types";
import { DISCOUNT_TYPES, type DiscountType } from "@/pages/purchases/types";
import type { Sale, SaleKind } from "@/pages/sales/types";
import { SaleKindPicker } from "@/pages/sales/sale-kind-picker";
import { itemFitsKind } from "@/pages/sales/sale-kinds";

type Line = {
  key: string;
  item_id: string;
  quantity: string;
  unit: string;
  unit_price: string;
  discount_type: DiscountType | undefined;
  discount_value: string;
  /** Saved without a price; priced from the sale page later. */
  price_later: boolean;
};
type Sellable = { item_id: string; available: number | string };

const PAYMENT_STATUSES = ["UNPAID", "PARTIAL", "PAID"] as const;
type PaymentStatus = (typeof PAYMENT_STATUSES)[number];
const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  UNPAID: "Unpaid",
  PARTIAL: "Partially paid",
  PAID: "Paid in full",
};
/** With lines priced later there is no bill to pay in full: money now is an advance. */
const LATER_PAYMENT_LABELS: Record<PaymentStatus, string> = {
  UNPAID: "No money yet",
  PARTIAL: "Advance taken",
  PAID: "Advance taken",
};
type PendingPayment = {
  status: PaymentStatus;
  amount: string;
  to_instrument_id: string;
  payment_date: string;
  transaction_ref: string;
  note: string;
};

const blankLine = (): Line => ({
  key: crypto.randomUUID(),
  item_id: "",
  quantity: "",
  unit: "",
  unit_price: "",
  discount_type: undefined,
  discount_value: "",
  price_later: false,
});
const num = (v: string) => (v.trim() === "" ? 0 : Number(v));

/** Laid out like New purchase: details, a line-items table with units and line discounts, an overall discount,
 *  then the payment. The kind chosen first decides which items and units the lines offer. */
export function SaleCreatePage() {
  usePageTitle("New sale");
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { confirm, confirmDialog } = useConfirm();
  const fmt = useFormatStock();

  const [kind, setKind] = useState<SaleKind | null>(null);
  const [customerId, setCustomerId] = useState("");
  const [batchId, setBatchId] = useState("");
  const [saleDate, setSaleDate] = useState(farmToday());
  const [warehouseId, setWarehouseId] = useState("");
  const [lines, setLines] = useState<Line[]>([blankLine()]);
  const [discountType, setDiscountType] = useState<DiscountType | undefined>(undefined);
  const [discountValue, setDiscountValue] = useState("");
  const [payment, setPayment] = useState<PendingPayment>({
    status: "UNPAID",
    amount: "",
    to_instrument_id: "",
    payment_date: farmToday(),
    transaction_ref: "",
    note: "",
  });
  const [detailsKey, setDetailsKey] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const { data: customers } = useAllRows<Customer>("/customers");
  // What the picked customer already owes or holds, so a credit sale is made knowing it.
  const { data: dues } = useGetData<CustomerDues>(`/customers/${customerId}/dues`, ["customers", customerId, "dues"], {
    enabled: !!customerId,
  });
  const owes = dues ? owedOf(dues) : 0;
  const advanceHeld = dues ? parseFloat(dues.advance) : 0;
  // A finalised batch takes no more income, so only running and sold ones are offered.
  const { data: batches } = useAllRows<Batch>("/batches");
  const openBatches = (batches?.results ?? []).filter((b) => b.status !== "CLOSED");
  const { data: warehouses } = useAllRows<Warehouse>("/warehouses");
  const unitLabel = useUnitLabel();

  // Only the chosen kind's items, every page of them: the picker searches in the browser.
  const kindQuery =
    kind === "CODED"
      ? "&is_unit_tracked=true"
      : kind === "FARM_MADE"
        ? "&is_farm_made=true"
        : "&is_unit_tracked=false&is_farm_made=false";
  const { data: itemsData } = useQuery({
    queryKey: ["items", "active", kind, "all"],
    queryFn: () => fetchAllPages<Item>(`/items?is_active=true${kindQuery}`, (url) => apiFetch<Paginated<Item>>(url)),
    enabled: kind !== null,
  });
  const allItems = itemsData?.results ?? [];
  const kindItems = kind ? allItems.filter((i) => itemFitsKind(i, kind)) : [];

  // What can be sold: sealed packs per QR item, or the chosen warehouse's balance per stock item.
  const sellableUrl =
    kind === "CODED"
      ? "/sales/sellable?kind=CODED"
      : kind === "STOCK" && warehouseId
        ? `/sales/sellable?kind=STOCK&warehouse_id=${warehouseId}`
        : null;
  const { data: sellable } = useGetData<Sellable[]>(
    sellableUrl ?? "/sales/sellable?kind=CODED",
    ["sales", "sellable", kind, warehouseId],
    { enabled: sellableUrl !== null }
  );

  /** A line's units: the item's base unit plus the units it comes in. A QR line's unit only names the pack (Bottle,
   * Pouch), so any of the item's units will do; stock and farm-made amounts any unit it is bought or used in. */
  const unitsFor = (itemId: string): string[] => {
    const item = allItems.find((i) => i.id === itemId);
    if (!item) return [];
    const extra = (item.itemUnits ?? [])
      .filter((u) => kind === "CODED" || u.is_purchasable || u.is_usable)
      .map((u) => u.unit);
    return [item.unit, ...extra.filter((u) => u !== item.unit)];
  };

  const createSale = usePostData<Sale, Record<string, unknown>>("/sales", ["sales"]);
  const clientKey = useClientKey();

  // Same order of operations as the server: each line net of its own discount, then the whole-sale discount.
  // Price later (docs/superpowers/specs/2026-12-25-price-later-sales-design.md): the bill isn't known yet, so
  // money taken now is the customer's advance, used on this sale once it is priced.
  const laterCount = lines.filter((l) => l.price_later).length;
  const pricingLater = laterCount > 0;
  const subtotal = toCents(lines.reduce((sum, l) => sum + lineNet(l), 0));
  // No whole-sale discount while pricing later: the save leaves it out, so the total must too.
  const overallDiscount = pricingLater
    ? 0
    : toCents(discountAmount(subtotal, discountType, discountValue === "" ? undefined : Number(discountValue)));
  const total = toCents(Math.max(0, subtotal - overallDiscount));
  const hasAnyDiscount = discountType !== undefined || lines.some((l) => l.discount_type !== undefined);
  const paymentAmount = payment.status === "PAID" && !pricingLater ? total : num(payment.amount);

  // Each kind has its own items, so switching always starts the lines over -- ask first if anything was typed.
  const chooseKind = async (next: SaleKind) => {
    if (next === kind) return;
    const typed = lines.some((l) => l.item_id || l.quantity || l.unit_price);
    if (kind && typed) {
      const ok = await confirm({
        title: "Clear the lines?",
        description: "Each kind of sale has its own items. Switching clears the lines you've entered.",
        confirmLabel: "Clear and switch",
      });
      if (!ok) return;
    }
    setKind(next);
    setLines([blankLine()]);
    setErrors({});
  };

  const setLine = (key: string, patch: Partial<Line>) =>
    setLines((all) => all.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  const validate = (): Record<string, string> => {
    const e: Record<string, string> = {};
    if (!saleDate) e.sale_date = "Choose the sale date";
    if (kind === "STOCK" && !warehouseId) e.warehouse_id = "Choose the warehouse the stock comes from";
    lines.forEach((l, i) => {
      if (!l.item_id) e[`${l.key}.item_id`] = "Choose an item";
      if (!(num(l.quantity) > 0)) e[`${l.key}.quantity`] = "Enter a quantity";
      if (!l.unit) e[`${l.key}.unit`] = "Choose a unit";
      if (!l.price_later && !(num(l.unit_price) > 0)) e[`${l.key}.unit_price`] = "Enter a price";
      if ((l.discount_type !== undefined) !== (l.discount_value !== "")) {
        e.lines = `Line ${i + 1}: pick a discount type and enter a value, or leave both blank.`;
      }
    });
    if (Object.keys(e).some((k) => k.includes(".")) && !e.lines)
      e.lines = "Fill in every line: item, quantity, unit and price (or tick Price later).";
    if (pricingLater && !customerId) e.customer_id = "Choose the customer: a sale priced later is owed by someone";
    if ((discountType !== undefined) !== (discountValue !== "")) {
      e.discount = "Pick a discount type and enter a value, or leave both blank.";
    }
    if (payment.status !== "UNPAID") {
      if (!(paymentAmount > 0)) e.payment = "Enter a valid payment amount.";
      else if (!pricingLater && payment.status === "PARTIAL" && paymentAmount >= total)
        e.payment = 'A partial payment must be less than the total — pick "Paid in full" instead.';
      else if (!payment.to_instrument_id) e.payment = "Choose the account the money went into.";
    }
    return e;
  };

  const submit = () => {
    if (!kind) return;
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) {
      if (e.lines ?? e.customer_id) toast.error(e.lines ?? e.customer_id!);
      return;
    }
    const paying = payment.status !== "UNPAID";
    const payload = {
      client_key: clientKey.key,
      kind,
      sale_date: saleDate,
      paid_amount: paying ? paymentAmount : 0,
      ...(customerId && { customer_id: customerId }),
      ...(batchId && { batch_id: batchId }),
      ...(kind === "STOCK" && { warehouse_id: warehouseId }),
      ...(discountType !== undefined && !pricingLater && { discount_type: discountType, discount_value: Number(discountValue) }),
      ...(paying && {
        paid_to_instrument_id: payment.to_instrument_id,
        payment_date: payment.payment_date || undefined,
        payment_transaction_ref: payment.transaction_ref.trim() || undefined,
        payment_note: payment.note.trim() || undefined,
      }),
      items: lines.map((l) => ({
        item_id: l.item_id,
        quantity: num(l.quantity),
        unit: l.unit,
        ...(!l.price_later && { unit_price: num(l.unit_price) }),
        ...(l.discount_type !== undefined && !l.price_later && {
          discount_type: l.discount_type,
          discount_value: Number(l.discount_value),
        }),
      })),
    };
    createSale.mutate(payload, {
      onSuccess: (sale) => {
        allowLeave();
        // The Overview charts are cached under ["analytics", ...], which the ["sales"] key never touches.
        void queryClient.invalidateQueries({ queryKey: ["analytics"] });
        toast.success(
          pricingLater
            ? paying
              ? `Sale recorded; ${formatTk(paymentAmount)} kept as advance until it is priced`
              : "Sale recorded; set its prices from the sale page"
            : paying
              ? `Sale recorded and ${formatTk(paymentAmount)} received`
              : "Sale recorded"
        );
        navigate(`/sales/${sale.id}`);
      },
      onError: (error) => {
        toast.error(error.message);
      },
    });
  };

  const typed =
    lines.some((l) => l.item_id || l.quantity || l.unit_price) ||
    !!customerId ||
    !!batchId ||
    discountType !== undefined ||
    payment.status !== "UNPAID";
  const { blocker, allowLeave } = useUnsavedGuard(typed);
  const saving = createSale.isPending;
  const disabled = kind === null;
  const detailsLine = lines.find((l) => l.key === detailsKey);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <Button variant="ghost" size="sm" className="w-fit" onClick={() => navigate("/sales/regular")}>
          <ArrowLeft />
          Back to sales
        </Button>
        <h2 className="text-xl font-semibold">Record a sale</h2>
        <p className="text-sm text-muted-foreground">For anything other than birds.</p>
      </div>

      <section className="flex flex-col gap-3">
        <h2 id="sale-kind-heading" className="text-base font-medium">
          What are you selling?
        </h2>
        <SaleKindPicker value={kind} onChange={(k) => void chooseKind(k)} />
      </section>

      <form
        className="flex flex-col gap-6"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <fieldset disabled={disabled} className={disabled ? "flex flex-col gap-6 opacity-50" : "flex flex-col gap-6"}>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Sale details</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="customer_id">{pricingLater ? "Customer" : "Customer (optional)"}</Label>
                <Select value={customerId} onValueChange={(v) => setCustomerId(v ?? "")}>
                  <SelectTrigger id="customer_id" className="w-full" aria-invalid={!!errors.customer_id}>
                    <SelectValue>
                      {(v: string) => customers?.results.find((c) => c.id === v)?.profile.name ?? "Walk-in"}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="">Walk-in</SelectItem>
                    {(customers?.results ?? []).map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.profile.name}
                        {c.company ? ` (${c.company})` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {errors.customer_id && <p className="text-xs text-destructive">{errors.customer_id}</p>}
                {customerId && (owes > 0 || advanceHeld > 0) && (
                  <p className="text-xs text-muted-foreground tabular-nums">
                    {[owes > 0 && `Owes ${formatTk(owes)}`, advanceHeld > 0 && `Advance ${formatTk(advanceHeld)}`].filter(Boolean).join(" · ")}
                  </p>
                )}
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="batch_id">Batch (optional)</Label>
                <Select value={batchId} onValueChange={(v) => setBatchId(v ?? "")}>
                  <SelectTrigger id="batch_id" className="w-full">
                    <SelectValue>
                      {(v: string) => openBatches.find((b) => b.id === v)?.batch_code ?? "Not for a batch"}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="">Not for a batch</SelectItem>
                    {openBatches.map((b) => (
                      <SelectItem key={b.id} value={b.id}>
                        {b.batch_code}
                        {b.status === "SOLD" ? " (sold)" : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {kind === "STOCK" && (
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="warehouse_id">Take stock from</Label>
                  <Select value={warehouseId} onValueChange={(v) => setWarehouseId(v ?? "")}>
                    <SelectTrigger id="warehouse_id" className="w-full" aria-invalid={!!errors.warehouse_id}>
                      <SelectValue>
                        {(v: string) => warehouses?.results.find((w) => w.id === v)?.name ?? "Select warehouse"}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {(warehouses?.results ?? []).map((w) => (
                        <SelectItem key={w.id} value={w.id}>
                          {w.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {errors.warehouse_id && <p className="text-xs text-destructive">{errors.warehouse_id}</p>}
                </div>
              )}
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="sale_date">Sale date</Label>
                {/* Capped at today: a future-dated sale shows in tables but in no chart. */}
                <Input
                  id="sale_date"
                  type="date"
                  max={farmToday()}
                  value={saleDate}
                  onChange={(e) => setSaleDate(e.target.value)}
                  aria-invalid={!!errors.sale_date}
                />
                {errors.sale_date && <p className="text-xs text-destructive">{errors.sale_date}</p>}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-base">Line items</CardTitle>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setLines((all) => [...all, blankLine()])}
              >
                <Plus />
                Add line
              </Button>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent [&>th]:text-xs [&>th]:text-muted-foreground">
                    <TableHead className="w-[34%] pl-0">Item</TableHead>
                    <TableHead className="w-[14%]">Quantity</TableHead>
                    <TableHead className="w-[16%]">Unit</TableHead>
                    <TableHead className="w-[18%]">Unit price (৳)</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                    <TableHead className="w-20 pr-0" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {lines.map((line) => {
                    const item = allItems.find((i) => i.id === line.item_id);
                    const stockLeft = sellable?.find((s) => s.item_id === line.item_id)?.available;
                    // Shown only once the counts are in, so a loading list never reads as "0 in stock".
                    const hint =
                      !line.item_id || !sellable
                        ? undefined
                        : kind === "CODED"
                          ? `${stockLeft ?? 0} sealed packs in stock`
                          : kind === "STOCK"
                            ? `${fmt.stock(stockLeft ?? 0, line.item_id, item?.unit ?? "")} in this warehouse`
                            : undefined;
                    const err = (f: string) => errors[`${line.key}.${f}`];
                    return (
                      <TableRow key={line.key} className="hover:bg-transparent [&>td]:py-3 [&>td]:align-top">
                        <TableCell className="pl-0">
                          <ItemCombobox
                            items={kindItems}
                            value={line.item_id}
                            invalid={!!err("item_id")}
                            onChange={(id) => setLine(line.key, { item_id: id, unit: "" })}
                          />
                          {hint && <p className="mt-1.5 text-xs text-muted-foreground tabular-nums">{hint}</p>}
                        </TableCell>
                        <TableCell>
                          {/* QR packs are whole: one scan each. */}
                          <NumericInput
                            allowDecimal={kind !== "CODED"}
                            decimalPlaces={3}
                            aria-label="Quantity"
                            aria-invalid={!!err("quantity")}
                            value={line.quantity}
                            onChange={(e) => setLine(line.key, { quantity: e.target.value })}
                          />
                        </TableCell>
                        <TableCell>
                          <Select
                            value={line.unit}
                            onValueChange={(v) => setLine(line.key, { unit: v ?? "" })}
                            disabled={!line.item_id}
                          >
                            <SelectTrigger className="w-full" aria-label="Unit" aria-invalid={!!err("unit")}>
                              <SelectValue>{(v: string) => (v ? unitLabel(v) : "Unit")}</SelectValue>
                            </SelectTrigger>
                            <SelectContent>
                              {unitsFor(line.item_id).map((u) => (
                                <SelectItem key={u} value={u}>
                                  {unitLabel(u)}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </TableCell>
                        <TableCell>
                          {line.price_later ? (
                            <div className="flex h-8 items-center gap-1.5 rounded-lg border border-dashed bg-muted/40 px-2.5 text-sm text-muted-foreground">
                              <Clock className="size-3.5" />
                              Set later
                            </div>
                          ) : (
                            <NumericInput
                              allowDecimal
                              decimalPlaces={2}
                              aria-label="Unit price"
                              aria-invalid={!!err("unit_price")}
                              value={line.unit_price}
                              onChange={(e) => setLine(line.key, { unit_price: e.target.value })}
                            />
                          )}
                          <label className="mt-1.5 flex w-fit cursor-pointer items-center gap-1.5 text-xs text-muted-foreground">
                            <Checkbox
                              checked={line.price_later}
                              onCheckedChange={(checked) =>
                                setLine(line.key, {
                                  price_later: !!checked,
                                  // Nothing to discount until there is a price.
                                  ...(checked && { unit_price: "", discount_type: undefined, discount_value: "" }),
                                })
                              }
                            />
                            Price later
                          </label>
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          <div className="flex h-8 items-center justify-end font-medium">
                            {line.price_later ? <span className="font-normal text-muted-foreground">—</span> : formatTk(lineNet(line))}
                          </div>
                        </TableCell>
                        <TableCell className="pr-0">
                          <div className="flex h-8 items-center justify-end gap-1">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              disabled={line.price_later}
                              aria-label={line.discount_type ? "Line discount (set)" : "Line discount"}
                              title={line.discount_type ? "This line has a discount" : "Add a line discount"}
                              className="relative"
                              onClick={() => setDetailsKey(line.key)}
                            >
                              <MoreHorizontal />
                              {/* The discount lives behind this button; the dot says one is set. */}
                              {line.discount_type && <span className="absolute top-0.5 right-0.5 size-1.5 rounded-full bg-primary" />}
                            </Button>
                            {lines.length > 1 && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                aria-label="Remove line"
                                onClick={() => setLines((all) => all.filter((l) => l.key !== line.key))}
                              >
                                <Trash2 />
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>

              <div className="mt-2 flex flex-col gap-4 border-t pt-4 sm:flex-row sm:items-start sm:justify-between">
                <p className="text-xs text-muted-foreground sm:max-w-xs sm:pt-1.5">
                  {kind === "CODED" && "These packs leave stock when a manager scans each one on the phone."}
                </p>

                <div className="w-full space-y-2.5 text-sm tabular-nums sm:w-96">
                  {!pricingLater && (
                    <div className="flex items-center justify-between gap-3">
                      <Label className="font-normal text-muted-foreground">Overall discount</Label>
                      <div className="flex items-center gap-2">
                        <Select
                          value={discountType ?? ""}
                          onValueChange={(v) => {
                            setDiscountType((v as DiscountType) || undefined);
                            if (!v) setDiscountValue("");
                          }}
                        >
                          <SelectTrigger className="w-32" aria-label="Overall discount type">
                            <SelectValue>{(v: DiscountType) => (v ? DISCOUNT_TYPE_LABELS[v] : "None")}</SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="">None</SelectItem>
                            {DISCOUNT_TYPES.map((t) => (
                              <SelectItem key={t} value={t}>
                                {DISCOUNT_TYPE_LABELS[t]}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        {discountType !== undefined && (
                          <NumericInput
                            allowDecimal
                            decimalPlaces={2}
                            className="w-24 text-right"
                            aria-label="Overall discount"
                            value={discountValue}
                            onChange={(e) => setDiscountValue(e.target.value)}
                          />
                        )}
                      </div>
                    </div>
                  )}
                  {errors.discount && <p className="text-right text-xs text-destructive">{errors.discount}</p>}

                  {pricingLater ? (
                    <>
                      {total > 0 && (
                        <div className="flex justify-between text-muted-foreground">
                          <span>Priced so far</span>
                          <span>{formatTk(total)}</span>
                        </div>
                      )}
                      <div className={cn("flex items-baseline justify-between", total > 0 && "border-t pt-2.5")}>
                        <span className="font-semibold">Total</span>
                        <span className="font-medium text-muted-foreground">Set later</span>
                      </div>
                      <p className="text-right text-xs text-muted-foreground">
                        {laterCount} {laterCount === 1 ? "line" : "lines"} to price. Add any overall discount when you set the
                        prices.
                      </p>
                    </>
                  ) : (
                    <>
                      {hasAnyDiscount && (
                        <>
                          <div className="flex justify-between text-muted-foreground">
                            <span>Subtotal</span>
                            <span>{formatTk(subtotal)}</span>
                          </div>
                          {overallDiscount > 0 && (
                            <div className="flex justify-between text-muted-foreground">
                              <span>Discount</span>
                              <span>−{formatTk(overallDiscount)}</span>
                            </div>
                          )}
                        </>
                      )}
                      <div className="flex items-baseline justify-between border-t pt-2.5">
                        <span className="font-semibold">Total</span>
                        <span className="text-base font-semibold">{formatTk(total)}</span>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-base">Payment</CardTitle>
              <Select
                value={payment.status}
                onValueChange={(v) => setPayment((p) => ({ ...p, status: (v as PaymentStatus) ?? "UNPAID" }))}
              >
                <SelectTrigger className="w-44" aria-label="Payment status">
                  <SelectValue>
                    {(v: PaymentStatus) => (pricingLater ? LATER_PAYMENT_LABELS[v] : PAYMENT_STATUS_LABELS[v])}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {PAYMENT_STATUSES.filter((s) => !pricingLater || s !== "PAID").map((s) => (
                    <SelectItem key={s} value={s}>
                      {pricingLater ? LATER_PAYMENT_LABELS[s] : PAYMENT_STATUS_LABELS[s]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </CardHeader>
            {pricingLater && (
              <CardContent className={payment.status !== "UNPAID" ? "pb-0" : undefined}>
                <p className="text-sm text-muted-foreground">
                  The bill isn't known yet. Money taken now is kept as the customer's advance and used on this sale
                  as soon as you set its prices.
                </p>
              </CardContent>
            )}
            {payment.status !== "UNPAID" && (
              <CardContent className="grid gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="payment_amount">Amount (৳)</Label>
                  <NumericInput
                    id="payment_amount"
                    allowDecimal
                    decimalPlaces={2}
                    disabled={payment.status === "PAID" && !pricingLater}
                    value={payment.status === "PAID" && !pricingLater ? String(total) : payment.amount}
                    onChange={(e) => setPayment((p) => ({ ...p, amount: e.target.value }))}
                  />
                  {payment.status === "PARTIAL" && !pricingLater && (
                    <p className="text-xs text-muted-foreground">
                      Due after this payment: {formatTk(Math.max(0, total - paymentAmount))}
                    </p>
                  )}
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="paid_to_instrument_id">Paid into</Label>
                  <FarmAccountSelect
                    id="paid_to_instrument_id"
                    value={payment.to_instrument_id}
                    onChange={(v) => setPayment((p) => ({ ...p, to_instrument_id: v }))}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="payment_date">Payment date</Label>
                  <Input
                    id="payment_date"
                    type="date"
                    value={payment.payment_date}
                    onChange={(e) => setPayment((p) => ({ ...p, payment_date: e.target.value }))}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="transaction_ref">Transaction ref (optional)</Label>
                  <Input
                    id="transaction_ref"
                    value={payment.transaction_ref}
                    onChange={(e) => setPayment((p) => ({ ...p, transaction_ref: e.target.value }))}
                  />
                </div>
                <div className="flex flex-col gap-1.5 sm:col-span-2">
                  <Label htmlFor="payment_note">Note (optional)</Label>
                  <Input
                    id="payment_note"
                    value={payment.note}
                    onChange={(e) => setPayment((p) => ({ ...p, note: e.target.value }))}
                  />
                </div>
                {errors.payment && <Alert className="sm:col-span-2">{errors.payment}</Alert>}
              </CardContent>
            )}
          </Card>
        </fieldset>

        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" disabled={saving} onClick={() => navigate("/sales/regular")}>
            Cancel
          </Button>
          <Button type="submit" disabled={disabled || saving}>
            {saving && <Loader2 className="animate-spin" />}
            Record sale
          </Button>
        </div>
      </form>

      <Dialog open={detailsLine !== undefined} onOpenChange={(open) => !open && setDetailsKey(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Line discount</DialogTitle>
            <DialogDescription>Taken off this line before any overall discount.</DialogDescription>
          </DialogHeader>
          {detailsLine && (
            <div className="flex items-center gap-2">
              <Label className="w-20 shrink-0">Discount</Label>
              <Select
                value={detailsLine.discount_type ?? ""}
                onValueChange={(v) =>
                  setLine(detailsLine.key, {
                    discount_type: (v as DiscountType) || undefined,
                    ...(!v && { discount_value: "" }),
                  })
                }
              >
                <SelectTrigger className="w-36" aria-label="Line discount type">
                  <SelectValue>{(v: DiscountType) => (v ? DISCOUNT_TYPE_LABELS[v] : "None")}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">None</SelectItem>
                  {DISCOUNT_TYPES.map((t) => (
                    <SelectItem key={t} value={t}>
                      {DISCOUNT_TYPE_LABELS[t]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <NumericInput
                allowDecimal
                decimalPlaces={2}
                disabled={detailsLine.discount_type === undefined}
                className="w-24"
                aria-label="Line discount value"
                value={detailsLine.discount_value}
                onChange={(e) => setLine(detailsLine.key, { discount_value: e.target.value })}
              />
            </div>
          )}
          <DialogFooter>
            <Button type="button" onClick={() => setDetailsKey(null)}>
              Done
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {confirmDialog}
      <UnsavedChangesDialog blocker={blocker} />
    </div>
  );
}
