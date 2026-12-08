import { useEffect } from "react";
import { Loader2 } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { Controller, useForm, useWatch } from "react-hook-form";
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
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PositiveIntegerInput } from "@/components/utils/NumaricInput";
import { usePostData, useAllRows } from "@/lib/api";
import { cn, humanizeEnum } from "@/lib/utils";
import { ALLOCATION_REASONS, type BatchHouseAllocation, type WeightRecord } from "@/pages/batches/types";
import { cycleDay } from "@/pages/batches/cycle-day";
import type { House } from "@/pages/houses/types";

const allocationSchema = z
  .object({
    from_house_id: z.string().optional(),
    to_house_id: z.string().optional(),
    quantity: z.coerce.number().int().positive("Must be a positive number"),
    reason: z.enum(ALLOCATION_REASONS, "Select a reason"),
    weight_baseline: z.enum(["LAST_WEIGHING", "NEXT_WEIGHING"]).optional(),
  })
  .refine((data) => data.from_house_id || data.to_house_id, {
    message: "Pick at least a from-house or a to-house",
    path: ["to_house_id"],
  });

type AllocationFormInput = z.input<typeof allocationSchema>;
type AllocationFormValues = z.output<typeof allocationSchema>;

type Baseline = NonNullable<AllocationFormValues["weight_baseline"]>;

/** Same limit as the server (lib/batch-snapshot RECENT_WEIGHING_DAYS): an older weighing can't stand in for moved birds. */
const RECENT_WEIGHING_DAYS = 2;

type AllocationFormDialogProps = { open: boolean; onOpenChange: (open: boolean) => void; batchId: string };

export function AllocationFormDialog({ open, onOpenChange, batchId }: AllocationFormDialogProps) {
  const {
    control,
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<AllocationFormInput, unknown, AllocationFormValues>({
    resolver: zodResolver(allocationSchema),
    defaultValues: { from_house_id: "", to_house_id: "", quantity: undefined, reason: undefined },
  });

  // Dialog stays mounted between opens — without this, a second allocation would
  // start from whatever was left in the form after the previous submit.
  useEffect(() => {
    if (open) {
      reset({ from_house_id: "", to_house_id: "", quantity: undefined, reason: undefined, weight_baseline: undefined });
    }
  }, [open, reset]);

  const { data: houses } = useAllRows<House>("/houses");
  // Same query as the Weight tab. Nobody weighs on a move day, so a transfer asks how the moved birds count
  // in each house's gain and FCR: at the source house's recent weighing, or restarting at the next one.
  const { data: weighings } = useAllRows<WeightRecord>(`/weight-records?batch_id=${batchId}`);
  const [reason, fromId, toId] = useWatch({ control, name: ["reason", "from_house_id", "to_house_id"] });
  const isTransfer = reason === "TRANSFER" && !!fromId && !!toId && fromId !== toId;
  const lastWeighing = (weighings?.results ?? [])
    .filter((w) => w.house_id === fromId)
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  const daysAgo = lastWeighing ? cycleDay(lastWeighing.date) - 1 : Infinity;
  const canUseLast = isTransfer && daysAgo <= RECENT_WEIGHING_DAYS;
  const queryClient = useQueryClient();

  const createAllocation = usePostData<BatchHouseAllocation, AllocationFormValues & { batch_id: string }>(
    "/batch-house-allocations",
    ["batch-house-allocations", batchId]
  );

  const onSubmit = (values: AllocationFormValues) => {
    const payload = {
      ...values,
      batch_id: batchId,
      from_house_id: values.from_house_id || undefined,
      to_house_id: values.to_house_id || undefined,
      // No recent weighing: nothing to choose, the server restarts both houses at their next weighing.
      weight_baseline: canUseLast ? (values.weight_baseline ?? "LAST_WEIGHING") : undefined,
    };
    return createAllocation.mutate(payload, {
      onSuccess: () => {
        // Allocations move birds between house balances — refetch the batch (detail + list).
        void queryClient.invalidateQueries({ queryKey: ["batches"] });
        toast.success("Allocation recorded");
        onOpenChange(false);
      },
      onError: (error) => {
        let hadFieldError = false;
        for (const key of ["from_house_id", "to_house_id", "quantity", "reason"] as const) {
          const message = error.fieldError(key);
          if (message) {
            setError(key, { message });
            hadFieldError = true;
          }
        }
        if (!hadFieldError) toast.error(error.message);
      },
    });
  };

  const houseOptions = houses?.results ?? [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Record allocation</DialogTitle>
          <DialogDescription>
            Move birds between houses (transfer) or correct a headcount (adjustment).
          </DialogDescription>
        </DialogHeader>

        <form className="flex flex-col gap-4" onSubmit={handleSubmit(onSubmit)}>
          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="from_house_id">From house (optional)</Label>
              <Controller
                control={control}
                name="from_house_id"
                render={({ field }) => (
                  <Select value={field.value ?? ""} onValueChange={field.onChange}>
                    <SelectTrigger id="from_house_id" className="w-full">
                      <SelectValue>
                        {(v: string) => houseOptions.find((h) => h.id === v)?.name ?? "None"}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {houseOptions.map((house) => (
                        <SelectItem key={house.id} value={house.id}>
                          {house.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="to_house_id">To house (optional)</Label>
              <Controller
                control={control}
                name="to_house_id"
                render={({ field }) => (
                  <Select value={field.value ?? ""} onValueChange={field.onChange}>
                    <SelectTrigger id="to_house_id" className="w-full" aria-invalid={!!errors.to_house_id}>
                      <SelectValue>
                        {(v: string) => houseOptions.find((h) => h.id === v)?.name ?? "None"}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {houseOptions.map((house) => (
                        <SelectItem key={house.id} value={house.id}>
                          {house.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </div>
          </div>
          {errors.to_house_id && <p className="-mt-2 text-xs text-destructive">{errors.to_house_id.message}</p>}

          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="quantity">Quantity</Label>
              <PositiveIntegerInput id="quantity" {...register("quantity")} aria-invalid={!!errors.quantity} />
              {errors.quantity && <p className="text-xs text-destructive">{errors.quantity.message}</p>}
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="reason">Reason</Label>
              <Controller
                control={control}
                name="reason"
                render={({ field }) => (
                  <Select value={field.value ?? ""} onValueChange={field.onChange}>
                    <SelectTrigger id="reason" className="w-full" aria-invalid={!!errors.reason}>
                      <SelectValue>{(v: string) => (v ? humanizeEnum(v) : "Select reason")}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {ALLOCATION_REASONS.map((reason) => (
                        <SelectItem key={reason} value={reason}>
                          {humanizeEnum(reason)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
              {errors.reason && <p className="text-xs text-destructive">{errors.reason.message}</p>}
            </div>
          </div>

          {isTransfer &&
            (canUseLast ? (
              <Controller
                control={control}
                name="weight_baseline"
                render={({ field }) => (
                  <fieldset className="flex flex-col gap-2">
                    <legend className="mb-1.5 text-sm font-medium">Count the moved birds' weight from</legend>
                    {(
                      [
                        [
                          "LAST_WEIGHING",
                          `The weighing ${daysAgo === 0 ? "today" : daysAgo === 1 ? "yesterday" : `${daysAgo} days ago`} · ${Math.round(Number(lastWeighing!.average_wt_grams))} g`,
                          "Both houses keep counting gain and FCR. The birds arrive at that weight.",
                        ],
                        [
                          "NEXT_WEIGHING",
                          "The next weighing",
                          "Both houses skip the days until their next weighing and restart their count there.",
                        ],
                      ] as const
                    ).map(([value, title, hint]) => (
                      <label
                        key={value}
                        className={cn(
                          "flex cursor-pointer gap-3 rounded-md border p-3 text-sm",
                          (field.value ?? "LAST_WEIGHING") === value && "border-primary bg-muted/50",
                        )}
                      >
                        <input
                          type="radio"
                          name={field.name}
                          value={value}
                          checked={(field.value ?? "LAST_WEIGHING") === value}
                          onChange={() => field.onChange(value as Baseline)}
                          className="mt-0.5 accent-primary"
                        />
                        <span className="flex flex-col gap-0.5">
                          <span className="font-medium">{title}</span>
                          <span className="text-xs text-muted-foreground">{hint}</span>
                        </span>
                      </label>
                    ))}
                  </fieldset>
                )}
              />
            ) : (
              <p className="text-xs text-muted-foreground">
                {houseOptions.find((h) => h.id === fromId)?.name ?? "The source house"} wasn't weighed in the last{" "}
                {RECENT_WEIGHING_DAYS} days, so both houses' weight gain and FCR restart at their next weighing.
              </p>
            ))}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting && <Loader2 className="animate-spin" />}
              Record allocation
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
