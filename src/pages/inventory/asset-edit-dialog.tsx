import { Controller, useForm, useWatch } from "react-hook-form";
import { Info, Loader2 } from "lucide-react";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { usePatchData } from "@/lib/api";
import { formatTk } from "@/lib/utils";
import { requiredNumber } from "@/lib/zod-helpers";
import { months, monthsUsed } from "@/pages/inventory/asset-utils";
import type { Asset } from "@/pages/inventory/types";

type Props = { asset: Asset; open: boolean; onOpenChange: (open: boolean) => void };

export function AssetEditDialog({ asset, open, onOpenChange }: Props) {
  const used = monthsUsed(asset);
  // Same floor the server uses: more than what's been used, in whole months.
  const least = Math.floor(used) + 1;
  const remaining = parseFloat(asset.book.remaining);

  const schema = z.object({
    useful_life_months: requiredNumber(
      z.coerce
        .number({ message: "Enter how many months you expect it to last" })
        .int("Use a whole number of months")
        .positive("It must last at least 1 month")
        .max(600, "That's more than 50 years. Check the number")
        .refine(
          // An unchanged life isn't re-checked: switching "whole farm" on a paid-off asset must still save.
          (n) => n === asset.useful_life_months || n >= least,
          `It has already used ${months(used)} of its life, so its life must be at least ${months(least)}`
        )
    ),
    farm_wide: z.boolean(),
  });
  type Input = z.input<typeof schema>;
  type Values = z.output<typeof schema>;

  const {
    control,
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting, isDirty, dirtyFields },
  } = useForm<Input, unknown, Values>({
    resolver: zodResolver(schema),
    values: { useful_life_months: asset.useful_life_months, farm_wide: asset.farm_wide },
  });

  const life = Number(useWatch({ control, name: "useful_life_months" }));
  const left = life - used;
  const newPerMonth = Number.isInteger(life) && left > 0 && remaining > 0 ? remaining / Math.max(left, 1) : null;

  const update = usePatchData<Asset, Partial<Values>>(`/assets/${asset.id}`, ["assets"]);

  const close = (next: boolean) => {
    if (!next) reset();
    onOpenChange(next);
  };

  // Send only what changed: switching "whole farm" on a paid-off asset shouldn't trip the life check.
  const onSubmit = (values: Values) =>
    update.mutate(
      {
        ...(dirtyFields.useful_life_months && { useful_life_months: values.useful_life_months }),
        ...(dirtyFields.farm_wide && { farm_wide: values.farm_wide }),
      },
      {
        onSuccess: () => {
          toast.success("Asset updated", { description: "Only batches that haven't closed yet use the new numbers." });
          close(false);
        },
        onError: (error) => {
          const field = error.fieldError("useful_life_months") ?? (error.status === 409 ? error.message : undefined);
          if (field) setError("useful_life_months", { message: field });
          else toast.error("Couldn't update the asset", { description: error.message });
        },
      }
    );

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Edit {asset.name}</DialogTitle>
          <DialogDescription>
            Lasting longer or shorter than you guessed? Change the life. What&apos;s left is spread over the months
            remaining. Closed batches never change.
          </DialogDescription>
        </DialogHeader>

        <form className="flex flex-col gap-4" onSubmit={handleSubmit(onSubmit)} noValidate>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="edit_life">Expected life (months)</Label>
            <Input
              id="edit_life"
              type="number"
              inputMode="numeric"
              step="1"
              min={least}
              {...register("useful_life_months")}
              aria-invalid={!!errors.useful_life_months}
            />
            {errors.useful_life_months ? (
              <p className="text-xs text-destructive">{errors.useful_life_months.message}</p>
            ) : (
              <p className="text-xs text-muted-foreground">{months(used)} of its life used so far.</p>
            )}
          </div>

          <Controller
            control={control}
            name="farm_wide"
            render={({ field }) => (
              <label htmlFor="edit_farm_wide" className="flex cursor-pointer items-start gap-3 rounded-lg border p-3">
                <Checkbox id="edit_farm_wide" checked={field.value} onCheckedChange={(v) => field.onChange(v === true)} className="mt-0.5" />
                <span className="flex flex-col gap-0.5">
                  <span className="text-sm font-medium">Whole farm</span>
                  <span className="text-xs text-muted-foreground">
                    Split each day across the batches running, instead of charging the batch in one house.
                  </span>
                </span>
              </label>
            )}
          />

          {newPerMonth !== null && life !== asset.useful_life_months && (
            <div className="flex items-start gap-2 rounded-lg bg-muted/60 p-3 text-sm">
              <Info className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              <p>
                {formatTk(remaining)} left over about {months(Math.round(left * 10) / 10)}: about{" "}
                <span className="font-semibold tabular-nums">{formatTk(newPerMonth)}</span> a month from now on.
              </p>
            </div>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => close(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={!isDirty || isSubmitting || update.isPending}>
              {(isSubmitting || update.isPending) && <Loader2 className="animate-spin" />}
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
