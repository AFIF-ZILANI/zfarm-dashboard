import { useState } from "react";
import { toast } from "sonner";
import { NumericInput } from "@/components/utils/NumaricInput";
import { useGetData, usePatchData } from "@/lib/api";
import { SettingForm } from "@/pages/settings/setting-form";

type FarmSettings = { day_start_hour: number; settlement_days: number };

/** How long a sold batch stays open for late costs and income before its books are final. */
export function SettlementCard() {
  const { data, isLoading, error, refetch } = useGetData<FarmSettings>("/farm-settings", ["farm-settings"]);
  const saved = data?.settlement_days;
  const [draft, setDraft] = useState<string | null>(null);
  const value = draft ?? (saved === undefined ? "" : String(saved));
  const days = Number(value);
  const valid = value !== "" && Number.isInteger(days) && days >= 0 && days <= 60;
  const dirty = draft !== null && days !== saved;
  const save = usePatchData<FarmSettings, { settlement_days: number }>("/farm-settings", ["farm-settings"]);

  const onSave = () =>
    save.mutate(
      { settlement_days: days },
      {
        onSuccess: () => {
          toast.success(`Sold batches now stay open ${days} ${days === 1 ? "day" : "days"}`);
          setDraft(null);
        },
        onError: (e) =>
          toast.error("Couldn't save the settlement window", {
            description: e.message,
          }),
      }
    );

  return (
    <SettingForm
      title="Days open after sale"
      description="Litter sales, an unscanned bottle or a late bill still count toward a sold batch's profit during this window. Then the batch closes and nothing more can be added."
      load={{ isLoading, error, refetch, what: "the settlement window" }}
      dirty={dirty}
      canSave={dirty && valid}
      saving={save.isPending}
      onSave={onSave}
      onDiscard={() => setDraft(null)}
      hint="You can still close a batch early from its page."
    >
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center gap-2">
          <NumericInput
            id="settlement-days"
            aria-label="Days open after sale"
            allowZero
            maxLength={2}
            className="w-24 tabular-nums"
            value={value}
            onChange={(e) => setDraft(e.target.value)}
            aria-invalid={!valid}
            aria-describedby="settlement-days-error"
          />
          <span className="text-sm text-muted-foreground">days</span>
        </div>
        {!valid && (
          <p id="settlement-days-error" className="text-xs text-destructive">
            Enter a number from 0 to 60.
          </p>
        )}
      </div>
    </SettingForm>
  );
}
