import { Controller, useForm, useWatch } from "react-hook-form";
import { Info, Loader2 } from "lucide-react";
import { zodResolver } from "@hookform/resolvers/zod";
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
import { usePatchData } from "@/lib/api";
import { formatTk } from "@/lib/utils";
import { requiredNumber } from "@/lib/zod-helpers";
import { batchesUsed } from "@/pages/inventory/asset-utils";
import type { Asset } from "@/pages/inventory/types";

type Props = {
  asset: Asset;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function AssetEditDialog({ asset, open, onOpenChange }: Props) {
  const used = batchesUsed(asset);
  const remaining = parseFloat(asset.book.remaining);

  const schema = z.object({
    useful_life_batches: requiredNumber(
      z.coerce
        .number({ message: "Enter how many batches you expect it to last" })
        .int("Use a whole number of batches")
        .positive("It must last at least 1 batch")
        .max(500, "That's more than 500 batches. Check the number")
        .refine(
          (n) => n > used,
          `It has already been charged to ${used} ${used === 1 ? "batch" : "batches"}, so its life must be more than ${used}`,
        ),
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
    formState: { errors, isSubmitting, isDirty },
  } = useForm<Input, unknown, Values>({
    resolver: zodResolver(schema),
    values: {
      useful_life_batches: asset.useful_life_batches,
      farm_wide: asset.farm_wide,
    },
  });

  const life = Number(useWatch({ control, name: "useful_life_batches" }));
  const left = life - used;
  const newPerBatch =
    Number.isInteger(life) && left > 0 && remaining > 0
      ? remaining / Math.max(left, 1)
      : null;

  const update = usePatchData<Asset, Values>(`/assets/${asset.id}`, ["assets"]);

  const close = (next: boolean) => {
    if (!next) reset();
    onOpenChange(next);
  };

  const onSubmit = (values: Values) =>
    update.mutate(values, {
      onSuccess: () => {
        toast.success("Asset updated", {
          description:
            "Only batches that haven't closed yet use the new numbers.",
        });
        close(false);
      },
      onError: (error) => {
        const field =
          error.fieldError("useful_life_batches") ??
          (error.status === 409 ? error.message : undefined);
        if (field) setError("useful_life_batches", { message: field });
        else
          toast.error("Couldn't update the asset", {
            description: error.message,
          });
      },
    });

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Edit {asset.name}</DialogTitle>
          <DialogDescription>
            Lasting longer or shorter than you guessed? Change the life.
            What&apos;s left is spread over the batches remaining. Closed
            batches never change.
          </DialogDescription>
        </DialogHeader>

        <form
          className="flex flex-col gap-4"
          onSubmit={handleSubmit(onSubmit)}
          noValidate
        >
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="edit_life">Expected life (batches)</Label>
            <Input
              id="edit_life"
              type="number"
              inputMode="numeric"
              step="1"
              min={Math.floor(used) + 1}
              {...register("useful_life_batches")}
              aria-invalid={!!errors.useful_life_batches}
            />
            {errors.useful_life_batches ? (
              <p className="text-xs text-destructive">
                {errors.useful_life_batches.message}
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">
                Charged to {used} {used === 1 ? "batch" : "batches"} so far.
              </p>
            )}
          </div>

          <Controller
            control={control}
            name="farm_wide"
            render={({ field }) => (
              <label
                htmlFor="edit_farm_wide"
                className="flex cursor-pointer items-start gap-3 rounded-lg border p-3"
              >
                <Checkbox
                  id="edit_farm_wide"
                  checked={field.value}
                  onCheckedChange={(v) => field.onChange(v === true)}
                  className="mt-0.5"
                />
                <span className="flex flex-col gap-0.5">
                  <span className="text-sm font-medium">Whole farm</span>
                  <span className="text-xs text-muted-foreground">
                    Split across the batches running, instead of charging one
                    house.
                  </span>
                </span>
              </label>
            )}
          />

          {newPerBatch !== null && life !== asset.useful_life_batches && (
            <div className="flex items-start gap-2 rounded-lg bg-muted/60 p-3 text-sm">
              <Info className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              <p>
                {formatTk(remaining)} left over {left}{" "}
                {left === 1 ? "batch" : "batches"}: about{" "}
                <span className="font-semibold tabular-nums">
                  {formatTk(newPerBatch)}
                </span>{" "}
                per batch from now on.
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
              disabled={!isDirty || isSubmitting || update.isPending}
            >
              {(isSubmitting || update.isPending) && (
                <Loader2 className="animate-spin" />
              )}
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
