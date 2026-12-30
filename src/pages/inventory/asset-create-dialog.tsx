import { useEffect, useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { ArrowRight, Info, Loader2 } from "lucide-react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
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
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { usePostData, useAllRows } from "@/lib/api";
import { formatTk } from "@/lib/utils";
import { requiredNumber } from "@/lib/zod-helpers";
import type { Asset, StockUnit } from "@/pages/inventory/types";

const assetSchema = z.object({
  stock_unit_id: z.string().min(1, "Pick the equipment's QR code"),
  name: z.string().trim().min(1, "Give the asset a name"),
  purchase_cost: requiredNumber(
    z.coerce
      .number({ message: "Enter what the asset cost" })
      .positive("Cost must be more than ৳0"),
  ),
  purchase_date: z.string().min(1, "Enter the purchase date"),
  useful_life_months: requiredNumber(
    z.coerce
      .number({ message: "Enter how many months you expect it to last" })
      .int("Use a whole number of months")
      .positive("It must last at least 1 month")
      .max(600, "That's more than 50 years. Check the number"),
  ),
  farm_wide: z.boolean(),
});
type AssetFormInput = z.input<typeof assetSchema>;
type AssetFormValues = z.output<typeof assetSchema>;

const FIELDS = [
  "stock_unit_id",
  "name",
  "purchase_cost",
  "purchase_date",
  "useful_life_months",
  "farm_wide",
] as const;

// Re-check a filled-in field so an earlier "Enter the cost" doesn't linger under a value.
const PREFILLED = { shouldValidate: true, shouldDirty: true } as const;

type AssetCreateDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

/** One unit's cost from its purchase line: the line total (after discount) split over its pieces. */
function unitCost(u: StockUnit): number | null {
  const line = u.purchase_item;
  if (!line) return null;
  const pieces = line.unit_count ?? parseFloat(line.quantity);
  const total = parseFloat(line.total_price);
  return pieces > 0 && Number.isFinite(total)
    ? Math.round((total / pieces) * 100) / 100
    : null;
}

const unitLabel = (u: StockUnit) => {
  const where = u.houseAllocations[0]?.house?.name ?? "warehouse";
  return `${u.purchase_item?.item.name ?? "Unknown item"} · ${u.id.slice(0, 8)} · ${where}`;
};

export function AssetCreateDialog({
  open,
  onOpenChange,
}: AssetCreateDialogProps) {
  const navigate = useNavigate();
  const {
    control,
    register,
    handleSubmit,
    reset,
    setValue,
    getValues,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<AssetFormInput, unknown, AssetFormValues>({
    resolver: zodResolver(assetSchema),
    defaultValues: {
      stock_unit_id: "",
      name: "",
      purchase_cost: "",
      purchase_date: "",
      useful_life_months: "",
      farm_wide: false,
    },
  });

  // Cleared as it opens, never inside the save: a reset there marks the blank form as already submitted.
  useEffect(() => {
    if (open) reset();
  }, [open, reset]);

  // Eligible = an EQUIPMENT coded unit still on the farm (linked, used or not) that isn't an asset yet.
  // ponytail: "EQUIPMENT" is a live ItemCategory.code a user can rename via Settings, which silently
  // empties this list -- needs a stable key (an is_system flag) if renaming it becomes a real risk.
  const { data: bound, isLoading: boundLoading } = useAllRows<StockUnit>(
    "/stock-units?status=BOUND&category=EQUIPMENT",
  );
  const { data: inUse, isLoading: inUseLoading } = useAllRows<StockUnit>(
    "/stock-units?status=IN_USE&category=EQUIPMENT",
  );
  const units = [...(bound?.results ?? []), ...(inUse?.results ?? [])].filter(
    (u) => !u.asset,
  );
  const unitsLoading = boundLoading || inUseLoading;

  const [cost, life, farmWide] = useWatch({
    control,
    name: ["purchase_cost", "useful_life_months", "farm_wide"],
  });
  const costN = Number(cost);
  const lifeN = Number(life);
  const perMonth =
    costN > 0 && Number.isInteger(lifeN) && lifeN > 0 ? costN / lifeN : null;
  const years = lifeN >= 12 ? ` (${Math.round((lifeN / 12) * 10) / 10} years)` : "";

  /** Fill what the purchase already knows; the person can still change any of it. */
  // What the last pick filled in: picking another unit replaces those, never what the person typed.
  const [filled, setFilled] = useState<{ name?: string; purchase_cost?: number; purchase_date?: string }>({});
  const prefillFrom = (unitId: string) => {
    const unit = units.find((u) => u.id === unitId);
    if (!unit) return;
    const untouched = <K extends keyof typeof filled>(key: K) => {
      const now = getValues(key);
      return now === "" || now === undefined || now === filled[key];
    };
    const next = {
      name: unit.purchase_item?.item.name,
      purchase_cost: unitCost(unit) ?? undefined,
      purchase_date: unit.purchase_item?.purchase?.purchase_date?.slice(0, 10),
    };
    if (next.name && untouched("name")) setValue("name", next.name, PREFILLED);
    if (next.purchase_cost !== undefined && untouched("purchase_cost")) setValue("purchase_cost", next.purchase_cost, PREFILLED);
    if (next.purchase_date && untouched("purchase_date")) setValue("purchase_date", next.purchase_date, PREFILLED);
    setFilled(next);
  };

  const queryClient = useQueryClient();
  const createAsset = usePostData<Asset, AssetFormValues>("/assets", [
    "assets",
  ]);

  const close = (next: boolean) => {
    if (!next) {
      setFilled({});
    }
    onOpenChange(next);
  };

  const onSubmit = (values: AssetFormValues) => {
    return createAsset.mutate(values, {
      onSuccess: (asset) => {
        void queryClient.invalidateQueries({ queryKey: ["stock-units"] });
        toast.success(`${asset.name} added`, {
          description: values.farm_wide
            ? "Each day's cost is split across the batches running."
            : "Batches in its house pay for their days, and the empty days before they arrive.",
        });
        close(false);
      },
      onError: (error) => {
        let hadFieldError = false;
        for (const key of FIELDS) {
          const message = error.fieldError(key);
          if (message) {
            setError(key, { message });
            hadFieldError = true;
          }
        }
        if (!hadFieldError)
          toast.error("Couldn't add the asset", { description: error.message });
      },
    });
  };

  const goToCodedUnits = () => {
    close(false);
    void navigate("/inventory/coded-units");
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add asset</DialogTitle>
          <DialogDescription>
            Register equipment that lasts for months or years. Its cost is
            charged by the day: batches pay for the days they use it.
          </DialogDescription>
        </DialogHeader>

        {!unitsLoading && units.length === 0 ? (
          <div className="flex flex-col gap-3 rounded-lg border border-dashed p-4 text-sm">
            <p className="font-medium">No equipment ready to register</p>
            <ol className="list-decimal space-y-1 pl-5 text-muted-foreground">
              <li>
                Add the item to the catalog with category Equipment and QR
                tracking on.
              </li>
              <li>Record its purchase.</li>
              <li>Print its QR label and scan it on the phone to link it.</li>
              <li>
                Move it to the house it&apos;s installed in (skip for whole-farm
                equipment).
              </li>
            </ol>
            <Button
              variant="outline"
              size="sm"
              className="w-fit"
              onClick={goToCodedUnits}
            >
              Go to coded units
              <ArrowRight />
            </Button>
          </div>
        ) : (
          <form
            className="flex flex-col gap-4"
            onSubmit={handleSubmit(onSubmit)}
            noValidate
          >
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="stock_unit_id">Equipment (QR code)</Label>
              <Controller
                control={control}
                name="stock_unit_id"
                render={({ field }) => (
                  <Select
                    value={field.value ?? ""}
                    onValueChange={(v) => {
                      field.onChange(v);
                      if (typeof v === "string") prefillFrom(v);
                    }}
                  >
                    <SelectTrigger
                      id="stock_unit_id"
                      className="w-full"
                      aria-invalid={!!errors.stock_unit_id}
                      disabled={unitsLoading}
                    >
                      <SelectValue>
                        {(v: string) => {
                          const unit = units.find((u) => u.id === v);
                          return unit
                            ? unitLabel(unit)
                            : unitsLoading
                              ? "Loading equipment…"
                              : "Pick the equipment";
                        }}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {units.map((unit) => (
                        <SelectItem key={unit.id} value={unit.id}>
                          {unitLabel(unit)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
              {errors.stock_unit_id ? (
                <p className="text-xs text-destructive">
                  {errors.stock_unit_id.message}
                </p>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Cost and date fill in from its purchase.
                </p>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="name">Name</Label>
              <Input
                id="name"
                placeholder="e.g. Brooder heater 1"
                {...register("name")}
                aria-invalid={!!errors.name}
              />
              {errors.name && (
                <p className="text-xs text-destructive">
                  {errors.name.message}
                </p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="purchase_cost">Cost (৳)</Label>
                <Input
                  id="purchase_cost"
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min="0"
                  {...register("purchase_cost")}
                  aria-invalid={!!errors.purchase_cost}
                />
                {errors.purchase_cost && (
                  <p className="text-xs text-destructive">
                    {errors.purchase_cost.message}
                  </p>
                )}
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="purchase_date">Bought on</Label>
                <Input
                  id="purchase_date"
                  type="date"
                  {...register("purchase_date")}
                  aria-invalid={!!errors.purchase_date}
                />
                {errors.purchase_date && (
                  <p className="text-xs text-destructive">
                    {errors.purchase_date.message}
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="useful_life_months">
                Expected life (months)
              </Label>
              <Input
                id="useful_life_months"
                type="number"
                inputMode="numeric"
                step="1"
                min="1"
                placeholder="e.g. 36"
                {...register("useful_life_months")}
                aria-invalid={!!errors.useful_life_months}
              />
              {errors.useful_life_months ? (
                <p className="text-xs text-destructive">
                  {errors.useful_life_months.message}
                </p>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Your best guess{years}. You can change it later. Batches
                  already closed never change.
                </p>
              )}
            </div>

            <Controller
              control={control}
              name="farm_wide"
              render={({ field }) => (
                <label
                  htmlFor="farm_wide"
                  className="flex cursor-pointer items-start gap-3 rounded-lg border p-3"
                >
                  <Checkbox
                    id="farm_wide"
                    checked={field.value}
                    onCheckedChange={(v) => field.onChange(v === true)}
                    className="mt-0.5"
                  />
                  <span className="flex flex-col gap-0.5">
                    <span className="text-sm font-medium">Whole farm</span>
                    <span className="text-xs text-muted-foreground">
                      For a generator, pump or vehicle that serves every house.
                      Its charge is split across the batches running. Leave off
                      for equipment fixed in one house.
                    </span>
                  </span>
                </label>
              )}
            />

            {perMonth !== null && (
              <div className="flex items-start gap-2 rounded-lg bg-muted/60 p-3 text-sm">
                <Info className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                <p>
                  About{" "}
                  <span className="font-semibold tabular-nums">
                    {formatTk(perMonth)}
                  </span>{" "}
                  a month ({formatTk(perMonth / 30.4375)} a day).{" "}
                  {farmWide
                    ? "Each day is split across the batches running."
                    : "A batch in its house pays for the days it's there."}{" "}
                  Empty days before a batch arrives (up to 30) are that batch&apos;s;
                  longer closures are idle cost in Finance. After{" "}
                  {lifeN} {lifeN === 1 ? "month" : "months"} it costs nothing
                  while it keeps working.
                </p>
              </div>
            )}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => close(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={isSubmitting || createAsset.isPending}
              >
                {(isSubmitting || createAsset.isPending) && (
                  <Loader2 className="animate-spin" />
                )}
                Add asset
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
