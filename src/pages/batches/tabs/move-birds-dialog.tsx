import type { ReactNode } from "react";
import { ArrowRight, Loader2, TriangleAlert } from "lucide-react";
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
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PositiveIntegerInput } from "@/components/utils/NumaricInput";
import { usePostData, useAllRows } from "@/lib/api";
import { cn, humanizeEnum } from "@/lib/utils";
import type { Batch, BatchHouseAllocation, HouseBalance, WeightRecord } from "@/pages/batches/types";
import { cycleDay } from "@/pages/batches/cycle-day";
import type { HouseListRow } from "@/pages/houses/types";

const birds = (n: number) => `${n.toLocaleString()} ${n === 1 ? "bird" : "birds"}`;

const moveSchema = (occupied: HouseBalance[]) =>
  z
    .object({
      from_house_id: z.string().min(1, "Pick where the birds are now"),
      to_house_id: z.string().min(1, "Pick where the birds go"),
      quantity: z.coerce.number().int().positive("Enter how many birds to move"),
      weight_baseline: z.enum(["LAST_WEIGHING", "NEXT_WEIGHING"]),
    })
    .superRefine((v, ctx) => {
      const from = occupied.find((b) => b.house_id === v.from_house_id);
      if (from && v.quantity > from.quantity)
        ctx.addIssue({ code: "custom", path: ["quantity"], message: `Only ${birds(from.quantity)} in ${from.house.name}` });
    });

type MoveInput = z.input<ReturnType<typeof moveSchema>>;
type MoveValues = z.output<ReturnType<typeof moveSchema>>;
type MovePayload = Omit<MoveValues, "weight_baseline"> & {
  batch_id: string;
  reason: "TRANSFER";
  weight_baseline?: MoveValues["weight_baseline"];
};

/** Same limit as the server (lib/batch-snapshot RECENT_WEIGHING_DAYS): an older weighing can't stand in for moved birds. */
const RECENT_WEIGHING_DAYS = 2;

const alive = (h: HouseListRow) => h.occupants.reduce((sum, o) => sum + o.alive, 0);

/** What is in a house now, for the list of places to move to. */
function houseNote(h: HouseListRow) {
  const n = alive(h);
  if (n > 0) return birds(n);
  return h.phase === "READY" ? "Empty" : humanizeEnum(h.phase);
}

/** Move a batch's birds from one house to another. Birds dying, being sold or placed for the first time are
 *  recorded elsewhere, so a move always has both houses. */
export function MoveBirdsDialog({ open, onOpenChange, batch }: { open: boolean; onOpenChange: (open: boolean) => void; batch: Batch }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Move birds</DialogTitle>
          <DialogDescription>Move birds of batch {batch.batch_code} from one house to another.</DialogDescription>
        </DialogHeader>
        {/* Mounted only while open, so every move starts from an empty form. */}
        <MoveBirdsForm batch={batch} onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function MoveBirdsForm({ batch, onClose }: { batch: Batch; onClose: () => void }) {
  const occupied = batch.houseBalances.filter((b) => b.quantity > 0);
  const {
    control,
    handleSubmit,
    setError,
    setValue,
    formState: { errors },
  } = useForm<MoveInput, unknown, MoveValues>({
    resolver: zodResolver(moveSchema(occupied)),
    defaultValues: {
      from_house_id: occupied.length === 1 ? occupied[0].house_id : "",
      to_house_id: "",
      quantity: "",
      weight_baseline: "LAST_WEIGHING",
    },
  });
  const [fromId, toId, typed] = useWatch({ control, name: ["from_house_id", "to_house_id", "quantity"] });

  const housesQ = useAllRows<HouseListRow>("/houses");
  // The server refuses to move birds into a house that is switched off.
  const targets = (housesQ.data?.results ?? []).filter((h) => h.is_active && h.id !== fromId);
  const from = occupied.find((b) => b.house_id === fromId);
  const to = targets.find((h) => h.id === toId);
  const count = Number(typed) || 0;
  const tooMany = !!from && count > from.quantity;
  const moving = tooMany ? 0 : count;

  // Same query as the Weight tab. Nobody weighs on a move day, so a move asks how the moved birds count in each
  // house's gain and FCR: at the source house's recent weighing, or restarting at the next one.
  const { data: weighings } = useAllRows<WeightRecord>(`/weight-records?batch_id=${batch.id}`);
  const lastWeighing = (weighings?.results ?? [])
    .filter((w) => w.house_id === fromId)
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  const daysAgo = lastWeighing ? cycleDay(lastWeighing.date) - 1 : Infinity;
  const canUseLast = daysAgo <= RECENT_WEIGHING_DAYS;

  const toNow = to ? alive(to) : 0;
  const otherBatches = to?.occupants.filter((o) => o.alive > 0 && o.batch_id !== batch.id).map((o) => o.batch_code) ?? [];
  const warnings = to
    ? [
        otherBatches.length > 0 && `${to.name} already has birds of batch ${otherBatches.join(", ")}.`,
        to.capacity !== null &&
          toNow + moving > to.capacity &&
          `${to.name} is meant for ${birds(to.capacity)}. It would hold ${(toNow + moving).toLocaleString()}.`,
        toNow === 0 && to.phase !== "READY" && `${to.name} isn't marked ready yet: ${humanizeEnum(to.phase).toLowerCase()}.`,
      ].filter((w): w is string => !!w)
    : [];

  const queryClient = useQueryClient();
  const move = usePostData<BatchHouseAllocation, MovePayload>("/batch-house-allocations", ["batch-house-allocations"]);

  const onSubmit = ({ weight_baseline, ...values }: MoveValues) =>
    move.mutate(
      {
        ...values,
        batch_id: batch.id,
        reason: "TRANSFER",
        // No recent weighing: nothing to choose, the server restarts both houses at their next weighing.
        weight_baseline: canUseLast ? weight_baseline : undefined,
      },
      {
        onSuccess: () => {
          // The batch's counts per house, and who is in each house, both changed.
          void queryClient.invalidateQueries({ queryKey: ["batches"] });
          void queryClient.invalidateQueries({ queryKey: ["houses"] });
          toast.success(`Moved ${birds(values.quantity)} to ${to?.name ?? "the house"}`);
          onClose();
        },
        onError: (error) => {
          const fields = (["from_house_id", "to_house_id", "quantity"] as const).filter((key) => error.fieldError(key));
          for (const key of fields) setError(key, { message: error.fieldError(key) });
          if (fields.length === 0) toast.error(error.message);
        },
      },
    );

  return (
    <form className="flex flex-col gap-5" onSubmit={handleSubmit(onSubmit)} noValidate>
      <div className="grid items-start gap-2 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
        <HouseTile id="from_house_id" label="From" error={errors.from_house_id?.message} now={from?.quantity} after={from && moving ? from.quantity - moving : undefined}>
          <Controller
            control={control}
            name="from_house_id"
            render={({ field }) => (
              <HouseSelect
                id="from_house_id"
                value={field.value}
                onChange={(id) => {
                  field.onChange(id);
                  if (id === toId) setValue("to_house_id", "");
                }}
                options={occupied.map((b) => ({ id: b.house_id, name: b.house.name, note: birds(b.quantity) }))}
                invalid={!!errors.from_house_id}
              />
            )}
          />
        </HouseTile>
        <ArrowRight aria-hidden className="size-5 rotate-90 justify-self-center text-muted-foreground sm:mt-7.5 sm:rotate-0" />
        <HouseTile id="to_house_id" label="To" error={errors.to_house_id?.message} now={to ? toNow : undefined} after={to && moving ? toNow + moving : undefined}>
          <Controller
            control={control}
            name="to_house_id"
            render={({ field }) => (
              <HouseSelect
                id="to_house_id"
                value={field.value}
                onChange={field.onChange}
                options={targets.map((h) => ({ id: h.id, name: h.name, note: houseNote(h) }))}
                placeholder={housesQ.isLoading ? "Loading houses…" : "Pick a house"}
                disabled={housesQ.isLoading}
                invalid={!!errors.to_house_id}
              />
            )}
          />
        </HouseTile>
      </div>
      {housesQ.error && !housesQ.data && <Alert>Couldn't load the houses. Close this and try again.</Alert>}

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="quantity">How many birds?</Label>
        <div className="flex gap-2">
          <Controller
            control={control}
            name="quantity"
            render={({ field }) => (
              <PositiveIntegerInput
                id="quantity"
                {...field}
                value={String(field.value ?? "")}
                className="h-10 flex-1 text-base tabular-nums"
                aria-invalid={!!errors.quantity || tooMany}
                aria-describedby="quantity-error"
              />
            )}
          />
          <Button
            type="button"
            variant="outline"
            className="h-10"
            disabled={!from}
            onClick={() => from && setValue("quantity", String(from.quantity), { shouldValidate: true })}
          >
            {from ? `All ${from.quantity.toLocaleString()}` : "All"}
          </Button>
        </div>
        <p id="quantity-error" aria-live="polite" className="text-xs text-destructive empty:hidden">
          {tooMany ? `Only ${birds(from.quantity)} in ${from.house.name}` : errors.quantity?.message}
        </p>
      </div>

      {warnings.length > 0 && (
        <div className="flex gap-2.5 rounded-lg border border-border bg-muted/50 p-3 text-sm">
          <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-warning" />
          <div className="flex flex-col gap-1">
            {warnings.map((w) => (
              <p key={w}>{w}</p>
            ))}
          </div>
        </div>
      )}

      {from && to && canUseLast && (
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
                    `The weighing ${daysAgo === 0 ? "today" : daysAgo === 1 ? "yesterday" : `${daysAgo} days ago`} (${Math.round(Number(lastWeighing.average_wt_grams))} g)`,
                    "Both houses keep counting gain and FCR.",
                  ],
                  ["NEXT_WEIGHING", "The next weighing", "Both houses restart gain and FCR at their next weighing."],
                ] as const
              ).map(([value, title, hint]) => (
                <label
                  key={value}
                  className={cn(
                    "flex cursor-pointer gap-3 rounded-lg border p-3 text-sm",
                    field.value === value && "border-primary bg-muted/50",
                  )}
                >
                  <input
                    type="radio"
                    name={field.name}
                    value={value}
                    checked={field.value === value}
                    onChange={() => field.onChange(value)}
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
      )}
      {from && to && weighings && !canUseLast && (
        <p className="text-xs text-muted-foreground">
          {from.house.name} wasn't weighed in the last {RECENT_WEIGHING_DAYS} days, so weight gain and FCR restart in both
          houses at their next weighing.
        </p>
      )}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={move.isPending}>
          {move.isPending && <Loader2 className="animate-spin" />}
          {moving ? `Move ${birds(moving)}` : "Move birds"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** One end of the move: the house, and its count now and after. */
function HouseTile({
  id,
  label,
  error,
  now,
  after,
  children,
}: {
  id: string;
  label: string;
  error?: string;
  now?: number;
  after?: number;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error ? (
        <p className="text-xs text-destructive">{error}</p>
      ) : (
        <p className="min-h-5 text-sm text-muted-foreground tabular-nums">
          {now === undefined ? null : after === undefined ? (
            `${birds(now)} now`
          ) : (
            <>
              {now.toLocaleString()} <span aria-label="becomes">→</span>{" "}
              <span className="font-medium text-foreground">{birds(after)}</span>
            </>
          )}
        </p>
      )}
    </div>
  );
}

function HouseSelect({
  id,
  value,
  onChange,
  options,
  placeholder = "Pick a house",
  disabled,
  invalid,
}: {
  id: string;
  value: string;
  onChange: (id: string) => void;
  options: { id: string; name: string; note: string }[];
  placeholder?: string;
  disabled?: boolean;
  invalid: boolean;
}) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v ?? "")} disabled={disabled}>
      <SelectTrigger id={id} className="w-full data-[size=default]:h-10" aria-invalid={invalid}>
        <SelectValue>
          {(v: string) =>
            options.find((o) => o.id === v)?.name ?? <span className="text-muted-foreground">{placeholder}</span>
          }
        </SelectValue>
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false}>
        {options.map((o) => (
          <SelectItem key={o.id} value={o.id} className="py-2">
            <span className="flex-1">{o.name}</span>
            <span className="text-muted-foreground tabular-nums">{o.note}</span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
