import { FarmAccountSelect } from "@/components/shared/farm-account-select";
import { Label } from "@/components/ui/label";
import { formatTk } from "@/lib/utils";
import type { MoneyBackChoice } from "@/pages/sales/return-math";

/** Shown when what the sale gives back is more than it still owes: the rest was paid, and goes back. `amount` 0
 * means the dialog's own sum saw nothing to give back but the server asked anyway, so no figure is shown. */
export function MoneyBackFields({
  amount,
  hasCustomer,
  value,
  onChange,
}: {
  amount: number;
  hasCustomer: boolean;
  value: MoneyBackChoice;
  onChange: (v: MoneyBackChoice) => void;
}) {
  return (
    <fieldset className="flex flex-col gap-2 rounded-lg border p-3">
      <legend className="px-1 text-sm font-medium">
        {amount > 0 ? `${formatTk(amount)} was` : "Some of it was"} already paid. How does it go back?
      </legend>
      <label className="flex cursor-pointer items-center gap-3 text-sm">
        <input type="radio" name="money-back" checked={value.how === "REFUND"} onChange={() => onChange({ ...value, how: "REFUND" })} />
        Refund it from a farm account
      </label>
      {value.how === "REFUND" && (
        <div className="flex flex-col gap-1.5 pl-7">
          <Label htmlFor="mb_account" className="text-xs text-muted-foreground">
            Paid back from
          </Label>
          <FarmAccountSelect id="mb_account" value={value.account} onChange={(account) => onChange({ ...value, account })} invalid={!value.account} />
        </div>
      )}
      <label className={`flex items-center gap-3 text-sm ${hasCustomer ? "cursor-pointer" : "cursor-not-allowed text-muted-foreground"}`}>
        <input
          type="radio"
          name="money-back"
          disabled={!hasCustomer}
          checked={value.how === "ADVANCE"}
          onChange={() => onChange({ ...value, how: "ADVANCE" })}
        />
        Keep it as the customer's advance
      </label>
      {!hasCustomer && <p className="pl-7 text-xs text-muted-foreground">This sale has no customer, so it can only be refunded.</p>}
    </fieldset>
  );
}
