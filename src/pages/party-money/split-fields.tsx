import { NumericInput } from "@/components/utils/NumaricInput";
import { formatDate, formatTk } from "@/lib/utils";
import { saleName } from "@/pages/customers/customer-money-types";
import type { Party } from "@/pages/party-money/supplier-split";
import type { PartyDues, useSplit } from "@/pages/party-money/use-split";

/** What an amount pays: the old balance and each open bill or sale, with the part it takes. */
export function SplitFields({ dues, split, party }: { dues: PartyDues; split: ReturnType<typeof useSplit>; party: Party }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium">What it pays</span>
        {split.isEdited && (
          <button type="button" className="text-xs font-medium text-primary underline-offset-4 hover:underline" onClick={split.reset}>
            Back to oldest first
          </button>
        )}
      </div>
      <ul className="divide-y rounded-lg border text-sm">
        {split.openingLeft > 0 && (
          <PartRow id="opening" label={party === "customer" ? "Owed before FMS" : "Old balance"} due={split.openingLeft} value={split.openingValue} onChange={split.editOpening} />
        )}
        {dues.bills.map((b) => {
          const [label, detail] =
            "ref_type" in b
              ? [saleName(b.ref_type), formatDate(b.sale_date)]
              : [b.invoice_no ? `Bill ${b.invoice_no}` : "Bill", formatDate(b.purchase_date)];
          return (
            <PartRow
              key={b.id}
              id={b.id}
              label={label}
              detail={detail}
              due={parseFloat(b.due)}
              value={split.billValue(b.id)}
              onChange={(v) => split.editBill(b.id, v)}
            />
          );
        })}
      </ul>
    </div>
  );
}

function PartRow({
  id,
  label,
  detail,
  due,
  value,
  onChange,
}: {
  id: string;
  label: string;
  detail?: string;
  due: number;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <li className="flex items-center justify-between gap-3 px-3 py-2">
      <label htmlFor={`part-${id}`} className="min-w-0">
        <span className="block truncate">{label}</span>
        <span className="block text-xs text-muted-foreground tabular-nums">
          {detail ? `${detail}, ` : ""}
          {formatTk(due)} due
        </span>
      </label>
      <NumericInput
        id={`part-${id}`}
        className="w-32 text-right"
        allowDecimal
        decimalPlaces={2}
        allowZero
        placeholder="0"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </li>
  );
}
