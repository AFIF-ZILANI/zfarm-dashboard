import { useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { farmInstant, farmToday } from "@/lib/farm-day";
import { Loader2 } from "lucide-react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { NumericInput } from "@/components/utils/NumaricInput";
import { type ApiError, useGetData, usePostData, useAllRows } from "@/lib/api";
import type { Item, LocationStockRow } from "@/pages/inventory/types";
import { formatEntered, formatStock } from "@/pages/inventory/stock-qty";
import type { House } from "@/pages/houses/types";
import { useBatchInHouse } from "@/pages/inventory/use-batch-in-house";
import { useUnitLabel } from "@/pages/inventory/use-unit-label";

const consumptionSchema = z.object({
  house_id: z.string().min(1, "Select a house"),
  item_id: z.string().min(1, "Select an item"),
  quantity: z
    .string()
    .min(1, "Enter a quantity")
    .transform(Number)
    .pipe(z.number("Enter a number").positive("Must be more than 0")),
  unit: z.string().min(1, "Select a unit"),
  date: z
    .string()
    .min(1, "Pick a date")
    .refine((d) => d <= farmToday(), "The date can't be in the future"),
  note: z.string(),
});

type ConsumptionFormInput = z.input<typeof consumptionSchema>;
type ConsumptionFormValues = z.output<typeof consumptionSchema>;
type ConsumptionBody = {
  house_id: string;
  item_id: string;
  quantity: number;
  unit: string;
  date: string;
  note?: string;
  for_home?: true;
  idempotency_key: string;
};

/** What "Record & add another" carries into the next blank form. */
type Kept = { house_id: string; date: string; label: string; key: string };

type ConsumptionFormDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

/** Feed (or any quantity-tracked item) used in a house -- the same draw the mobile "Use supplies" form
 *  records. A QR-coded item is used one unit at a time (By code), so it isn't offered here. */
export function ConsumptionFormDialog({ open, onOpenChange }: ConsumptionFormDialogProps) {
  const [kept, setKept] = useState<Kept | null>(null);
  const queryClient = useQueryClient();
  const save = usePostData<unknown, ConsumptionBody>("/consumptions", ["consumptions"]);

  const change = (next: boolean) => {
    // A save on its way can't be taken back, so stay until it's known whether it worked.
    if (save.isPending) return;
    setKept(null);
    save.reset();
    onOpenChange(next);
  };

  const submit = (body: ConsumptionBody, label: string, next: Kept | null) =>
    save.mutate(body, {
      onSuccess: () => {
        // A use moves stock, batch cost and every total on this page: refetch whatever is on screen.
        void queryClient.invalidateQueries();
        setKept(next);
        if (next) return; // the next form says what was recorded
        toast.success(`Recorded ${label}`);
        onOpenChange(false);
      },
      onError: (error) => {
        void queryClient.invalidateQueries({ queryKey: ["stock-at-location"] });
        // The first try did save, only its answer got lost on the way.
        if (error.status === 409 && error.detail.includes("idempotency_key")) {
          toast.info("This was already saved. Check it in the list.");
          void queryClient.invalidateQueries();
          setKept(null);
          save.reset();
          onOpenChange(false);
        }
      },
    });

  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Record consumption</DialogTitle>
          <DialogDescription>
            Feed or supplies used in a house. It comes off that house's stock.
          </DialogDescription>
        </DialogHeader>
        {/* A new form for every record, never one that is reset: resetting react-hook-form while its fields are on
            screen left the old quantity in place and marked the empty form as already submitted (red at once).
            It unmounts with the dialog; the key replaces it for "add another". */}
        <ConsumptionForm
          key={kept?.key ?? "first"}
          kept={kept}
          error={save.error}
          onSubmit={submit}
          onCancel={() => change(false)}
        />
      </DialogContent>
    </Dialog>
  );
}

type ConsumptionFormProps = {
  kept: Kept | null;
  error: ApiError | null;
  onSubmit: (body: ConsumptionBody, label: string, next: Kept | null) => Promise<void>;
  onCancel: () => void;
};

function ConsumptionForm({ kept, error, onSubmit, onCancel }: ConsumptionFormProps) {
  // Fixed for the life of the form, so a double click or a retry sends exactly the same record.
  const [{ openedAt, key }] = useState(() => ({ openedAt: new Date(), key: crypto.randomUUID() }));
  const [again, setAgain] = useState(false);
  // Always starts on the farm's birds, also after "add another": the wrong one here would skew a batch or hide its feed.
  const [forHome, setForHome] = useState(false);

  const {
    control,
    register,
    handleSubmit,
    setValue,
    setFocus,
    setError,
    clearErrors,
    formState: { errors, isSubmitting },
  } = useForm<ConsumptionFormInput, unknown, ConsumptionFormValues>({
    resolver: zodResolver(consumptionSchema),
    shouldFocusError: false, // it goes to Quantity before House; send() picks the first one from the top
    defaultValues: {
      house_id: kept?.house_id ?? "",
      item_id: "",
      quantity: "",
      unit: "",
      date: kept?.date ?? farmToday(openedAt),
      note: "",
    },
  });

  const [houseId, itemId, quantity, unit, date] = useWatch({
    control,
    name: ["house_id", "item_id", "quantity", "unit", "date"],
  });

  const { data: houses } = useAllRows<House>("/houses?is_active=true");
  const { data: catalog } = useAllRows<Item>("/items");
  const items = new Map((catalog?.results ?? []).map((i) => [i.id, i]));
  const unitLabel = useUnitLabel();
  const batch = useBatchInHouse(houseId, date);

  // Only what is actually in the house: the server refuses a draw bigger than the house's stock.
  const {
    data: houseStock,
    isError: stockFailed,
    refetch: refetchStock,
  } = useGetData<LocationStockRow[]>(`/houses/${houseId}/stock`, ["stock-at-location", "HOUSE", houseId], {
    enabled: !!houseId,
  });
  const onHand =
    houseStock && catalog
      ? houseStock.flatMap((s) => {
          const item = items.get(s.item_id);
          return item && item.is_active && !item.is_unit_tracked && Number(s.balance) > 0 ? [{ item, balance: Number(s.balance) }] : [];
        })
      : undefined;
  const selected = onHand?.find((s) => s.item.id === itemId);
  const units = selected ? usableUnits(selected.item) : [];

  const factor = units.find((u) => u.code === unit)?.factor ?? 0;
  const used = Number(quantity) * factor;
  const left = selected ? selected.balance - used : 0;
  // The balance keeps 4 decimals; anything smaller is float drift (0.1 + 0.2).
  const tooMuch = !!selected && left < -0.00005;
  const quantityError =
    errors.quantity?.message ?? (tooMuch ? `Only ${formatStock(selected.balance, selected.item)} in this house` : undefined);

  const clearItem = () => {
    setValue("item_id", "");
    setValue("unit", "");
    setValue("quantity", "");
    clearErrors(["item_id", "unit", "quantity"]);
  };

  const send = (addAnother: boolean) =>
    handleSubmit((values) => {
      if (batch.closed && !forHome) return setFocus("date");
      if (!selected) return setError("item_id", { message: "This is no longer in the house. Pick another item" });
      if (tooMuch) return setFocus("quantity");
      setAgain(addAnother);
      const house = houses?.results.find((h) => h.id === values.house_id)?.name ?? "the house";
      const label = `${formatEntered(values.quantity, values.unit, selected.item, unitLabel)} ${selected.item.name} in ${house}${forHome ? ", for home animals" : ""}`;
      const note = values.note.trim();
      return onSubmit(
        {
          house_id: values.house_id,
          item_id: values.item_id,
          quantity: values.quantity,
          unit: values.unit,
          date: farmInstant(values.date, openedAt),
          ...(note && { note }),
          ...(forHome && { for_home: true as const }),
          idempotency_key: key,
        },
        label,
        addAnother ? { house_id: values.house_id, date: values.date, label, key } : null
      );
    }, (invalid) => {
      const first = (["house_id", "item_id", "quantity", "unit", "date"] as const).find((name) => invalid[name]);
      if (first) setFocus(first);
    });

  return (
    <form className="flex flex-col gap-4" noValidate onSubmit={send(false)}>
      {kept && (
        <Alert tone="info" title={`Recorded ${kept.label}`}>
          Now the next one. The house and date are kept; change them if they're different.
        </Alert>
      )}

      <div className="flex flex-col gap-1.5">
        <span id="consumption-for" className="text-sm leading-none font-medium">Used for</span>
        <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1" role="radiogroup" aria-labelledby="consumption-for">
          {[false, true].map((home) => (
            <Button
              key={String(home)}
              type="button"
              role="radio"
              aria-checked={forHome === home}
              variant={forHome === home ? "outline" : "ghost"}
              size="sm"
              onClick={() => setForHome(home)}
            >
              {home ? "Home animals" : "Farm birds"}
            </Button>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="consumption-house">{forHome ? "Taken from house" : "House"}</Label>
        <Controller
          control={control}
          name="house_id"
          render={({ field }) => (
            <Select
              value={field.value}
              onValueChange={(v) => {
                // The list also reports null when its options reload; that isn't a choice anyone made.
                if (!v || v === field.value) return;
                field.onChange(v);
                clearItem();
              }}
            >
              <SelectTrigger ref={field.ref} id="consumption-house" className="w-full" aria-invalid={!!errors.house_id}>
                <SelectValue>{(v: string) => houses?.results.find((h) => h.id === v)?.name ?? "Select house"}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {(houses?.results ?? []).map((h) => (
                  <SelectItem key={h.id} value={h.id}>
                    {h.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        />
        {errors.house_id && <p className="text-xs text-destructive">{errors.house_id.message}</p>}
        {forHome ? (
          <p className="text-xs text-muted-foreground">Your own use: no batch is charged, and it isn't a farm cost.</p>
        ) : (
          batch.note && (
            <p className={batch.closed ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>{batch.note}</p>
          )
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="consumption-item">Item</Label>
        <Controller
          control={control}
          name="item_id"
          render={({ field }) => (
            <Select
              value={field.value}
              disabled={!onHand?.length}
              onValueChange={(v) => {
                if (!v || v === field.value) return;
                // An amount typed for another item means nothing for this one (3 bags of feed, 3 kg of husk).
                if (field.value) clearItem();
                field.onChange(v);
                const picked = onHand?.find((s) => s.item.id === v);
                const choices = picked ? usableUnits(picked.item) : [];
                // Feed is used by the bag, so start there, as the phone app does.
                setValue("unit", (choices.find((u) => u.code === "BAG") ?? choices[0])?.code ?? "");
                clearErrors("unit");
              }}
            >
              <SelectTrigger ref={field.ref} id="consumption-item" autoFocus={!!kept} className="w-full" aria-invalid={!!errors.item_id}>
                <SelectValue>
                  {(v: string) =>
                    v
                      ? (items.get(v)?.name ?? "Item")
                      : !houseId
                        ? "Pick a house first"
                        : onHand
                          ? onHand.length > 0
                            ? "Select item"
                            : "Nothing here to use"
                          : stockFailed
                            ? "Couldn't load the stock"
                            : "Loading stock…"
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {(onHand ?? []).map((s) => (
                  <SelectItem key={s.item.id} value={s.item.id}>
                    {s.item.name} · {formatStock(s.balance, s.item)} on hand
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        />
        {errors.item_id && <p className="text-xs text-destructive">{errors.item_id.message}</p>}
        {onHand?.length === 0 && (
          <p className="text-xs text-muted-foreground">
            Nothing in this house to use by quantity. Move stock here first (Stock ledger → Move stock).
          </p>
        )}
        {stockFailed && (
          <Button type="button" variant="outline" size="sm" className="self-start" onClick={() => void refetchStock()}>
            Try again
          </Button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="consumption-quantity">Quantity</Label>
          <NumericInput
            id="consumption-quantity"
            allowDecimal
            decimalPlaces={3}
            autoComplete="off"
            placeholder="e.g. 3"
            {...register("quantity")}
            aria-invalid={!!quantityError}
          />
          {quantityError ? (
            <p className="text-xs text-destructive">{quantityError}</p>
          ) : (
            selected && (
              <p className="text-xs text-muted-foreground">
                {formatStock(selected.balance, selected.item)} in this house
                {used > 0 && `, ${formatStock(Math.max(left, 0), selected.item)} left after this`}
              </p>
            )
          )}
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="consumption-unit">Unit</Label>
          <Controller
            control={control}
            name="unit"
            render={({ field }) => (
              <Select value={field.value} disabled={!selected} onValueChange={(v) => v && field.onChange(v)}>
                <SelectTrigger ref={field.ref} id="consumption-unit" className="w-full" aria-invalid={!!errors.unit}>
                  <SelectValue>{(v: string) => (v ? unitLabel(v) : "Unit")}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {units.map((u) => (
                    <SelectItem key={u.code} value={u.code}>
                      {unitLabel(u.code)}
                      {selected && u.factor !== 1 && ` · ${u.factor} ${unitLabel(selected.item.unit).toLowerCase()}`}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="consumption-date">Date</Label>
          <Input id="consumption-date" type="date" max={farmToday()} {...register("date")} aria-invalid={!!errors.date} />
          {errors.date && <p className="text-xs text-destructive">{errors.date.message}</p>}
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="consumption-note">Note (optional)</Label>
          <Input id="consumption-note" autoComplete="off" {...register("note")} />
        </div>
      </div>

      {error && !isSubmitting && (
        // Status 0 = no answer came back, so it may have been saved; trying again is safe, the key stops a second one.
        <Alert title={error.status === 0 ? "No answer from the server" : "Not recorded"}>
          {error.message}
          {error.status === 0 && " It won't be recorded twice."}
        </Alert>
      )}

      <DialogFooter>
        <Button type="button" variant="outline" disabled={isSubmitting} onClick={onCancel}>
          Cancel
        </Button>
        <Button type="button" variant="outline" disabled={isSubmitting} onClick={send(true)}>
          {isSubmitting && again && <Loader2 className="animate-spin" />}
          Record & add another
        </Button>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting && !again && <Loader2 className="animate-spin" />}
          Record consumption
        </Button>
      </DialogFooter>
    </form>
  );
}

/** The units this item can be used in, base unit first, each with its size in the base unit. */
function usableUnits(item: Item) {
  return [
    { code: item.unit, factor: 1 },
    ...(item.itemUnits ?? [])
      .filter((u) => u.is_usable && u.unit !== item.unit)
      .map((u) => ({ code: u.unit, factor: Number(u.factor_to_base) })),
  ];
}
