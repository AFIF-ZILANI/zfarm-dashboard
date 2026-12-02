import { useState } from "react";
import { toast } from "sonner";
import { Alert } from "@/components/ui/alert";
import { Label } from "@/components/ui/label";
import { NumericInput } from "@/components/utils/NumaricInput";
import { useGetData, usePatchData } from "@/lib/api";
import { cn } from "@/lib/utils";
import { pctProblem } from "@/pages/finance/profit-split-math";
import { useRefreshSplit } from "@/pages/finance/use-refresh-split";
import { SettingForm } from "@/pages/settings/setting-form";

type Split = {
  split_reinvest: number;
  split_reserve: number;
  split_owner: number;
  split_tax: number;
};
const FIELDS: { key: keyof Split; label: string; help: string }[] = [
  {
    key: "split_reinvest",
    label: "Reinvestment",
    help: "Back into the next batches",
  },
  { key: "split_reserve", label: "Reserve", help: "Kept for bad months" },
  { key: "split_owner", label: "Owner", help: "Paid out to the owner" },
  { key: "split_tax", label: "Tax", help: "Set aside from the reserve" },
];
const SHARES = FIELDS.slice(0, 3);
const num = (v: string) => (v.trim() === "" ? NaN : Number(v));

/** How a closed batch's profit is shared. One batch can still be split differently when it is decided. */
export function SplitCard() {
  const { data, isLoading, error, refetch } = useGetData<Split>("/farm-settings", ["farm-settings"]);
  const [draft, setDraft] = useState<Record<keyof Split, string> | null>(null);
  const refresh = useRefreshSplit();
  const save = usePatchData<Split, Split>("/farm-settings", ["farm-settings"]);

  const saved = Object.fromEntries(FIELDS.map(({ key }) => [key, data ? String(data[key]) : ""])) as Record<
    keyof Split,
    string
  >;
  const value = draft ?? saved;
  const split = Object.fromEntries(FIELDS.map(({ key }) => [key, num(value[key])])) as Split;
  const problem = pctProblem({
    reinvest: split.split_reinvest,
    reserve: split.split_reserve,
    owner: split.split_owner,
    tax: split.split_tax,
  });
  const dirty = !!data && FIELDS.some(({ key }) => split[key] !== data[key]);
  const total =
    Math.round(SHARES.reduce((s, { key }) => s + (Number.isFinite(split[key]) ? split[key] : 0), 0) * 100) / 100;

  const onSave = () =>
    save.mutate(split, {
      onSuccess: () => {
        refresh();
        toast.success("Profit split saved");
        setDraft(null);
      },
      onError: (e) =>
        toast.error("Couldn't save the profit split", {
          description: e.message,
        }),
    });

  const field = ({ key, label, help }: (typeof FIELDS)[number]) => (
    <div key={key} className="flex flex-col gap-1.5">
      <Label htmlFor={key}>{label}</Label>
      <div className="relative">
        <NumericInput
          id={key}
          allowDecimal
          decimalPlaces={2}
          allowZero
          className="pr-8 tabular-nums"
          value={value[key]}
          onChange={(e) => setDraft({ ...value, [key]: e.target.value })}
        />
        <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground">
          %
        </span>
      </div>
      <p className="text-xs text-muted-foreground">{help}</p>
    </div>
  );

  return (
    <SettingForm
      title="Share of each closed batch's profit"
      description="Changing it doesn't touch batches already split, and you can split one batch differently when you decide it."
      load={{ isLoading, error, refetch, what: "the profit split" }}
      dirty={dirty}
      canSave={dirty && !problem}
      saving={save.isPending}
      onSave={onSave}
      onDiscard={() => setDraft(null)}
    >
      <div className="flex flex-col gap-5">
        <div className="grid gap-4 sm:grid-cols-3">{SHARES.map(field)}</div>
        <div className="flex items-center justify-between border-t pt-3 text-sm">
          <span className="text-muted-foreground">Reinvestment + reserve + owner</span>
          <span className={cn("font-medium tabular-nums", total === 100 ? "text-success" : "text-destructive")}>
            {total}% <span className="font-normal text-muted-foreground">of 100%</span>
          </span>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">{field(FIELDS[3]!)}</div>
        {problem && dirty && <Alert title="Can't save this split">{problem}</Alert>}
      </div>
    </SettingForm>
  );
}
