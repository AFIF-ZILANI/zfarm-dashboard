import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { NumericInput } from "@/components/utils/NumaricInput";
import { useGetData, usePostData } from "@/lib/api";
import { formatDate, formatTk } from "@/lib/utils";
import { saleName, type CustomerDues } from "@/pages/customers/customer-money-types";
import { useRefreshCustomerMoney } from "@/pages/customers/use-refresh-customer-money";

type Props = { customerId: string; customerName: string; open: boolean; onOpenChange: (open: boolean) => void };

/** Settles one due from the advance a customer holds. No money changes hands. */
export function UseAdvanceDialog({ customerId, customerName, open, onOpenChange }: Props) {
  const { data: dues, error } = useGetData<CustomerDues>(`/customers/${customerId}/dues`, ["customers", customerId, "dues"], {
    enabled: open,
    staleTime: 0,
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Use advance of {customerName}</DialogTitle>
          <DialogDescription>
            Money they paid ahead clears something they owe now. Nothing moves in your accounts. One due at a time.
          </DialogDescription>
        </DialogHeader>
        {error ? (
          <Alert title="Couldn't load what's owed">{error.message}</Alert>
        ) : dues ? (
          <UseAdvanceForm customerId={customerId} dues={dues} onDone={() => onOpenChange(false)} />
        ) : (
          <Skeleton className="h-48 w-full" />
        )}
      </DialogContent>
    </Dialog>
  );
}

function UseAdvanceForm({ customerId, dues, onDone }: { customerId: string; dues: CustomerDues; onDone: () => void }) {
  const held = parseFloat(dues.advance);
  // What can be settled, the old balance first and then the oldest sale.
  const targets = [
    ...(parseFloat(dues.opening_left) > 0
      ? [{ key: "opening", ref_type: "CUSTOMER_OPENING", ref_id: null as string | null, label: "Owed before FMS", detail: "", due: parseFloat(dues.opening_left) }]
      : []),
    ...dues.bills.map((b) => ({
      key: b.id,
      ref_type: b.ref_type as string,
      ref_id: b.id as string | null,
      label: saleName(b.ref_type),
      detail: `${formatDate(b.sale_date)}, `,
      due: parseFloat(b.due),
    })),
  ];
  // Null until the owner picks or types: then the first due, as much of it as the advance covers.
  const [picked, setPicked] = useState<string | null>(null);
  const [typed, setTyped] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const target = targets.find((t) => t.key === picked) ?? targets[0];
  const fits = target ? Math.round(Math.min(held, target.due) * 100) / 100 : 0;
  const value = typed === null ? fits : Number(typed) || 0;
  const problem = !target
    ? "Nothing is due."
    : value <= 0
      ? "Enter how much to use."
      : value > held
        ? `They hold an advance of ${formatTk(held)}.`
        : value > target.due
          ? `Only ${formatTk(target.due)} is due on that.`
          : null;

  const refresh = useRefreshCustomerMoney();
  const use = usePostData<unknown, Record<string, unknown>>(`/customers/${customerId}/use-advance`, ["customers"]);
  const save = () => {
    setTried(true);
    if (problem || !target) return;
    void use.mutate(
      { ref_type: target.ref_type, ref_id: target.ref_id, amount: value },
      {
        onSuccess: () => {
          refresh();
          toast.success(`${formatTk(value)} of the advance used`);
          onDone();
        },
        onError: (error) => toast.error(error.message),
      }
    );
  };

  return (
    <form
      className="flex max-h-[70vh] flex-col gap-4 overflow-y-auto pr-1"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <p className="text-sm">
        They hold <span className="font-medium tabular-nums">{formatTk(held)}</span>.
        {value > 0 && value <= held && (
          <>
            {" "}
            <span className="font-medium tabular-nums">{formatTk(Math.round((held - value) * 100) / 100)}</span> stays with them.
          </>
        )}
      </p>
      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1.5 text-sm font-medium">What it pays</legend>
        <ul className="divide-y rounded-lg border text-sm">
          {targets.map((t) => (
            <li key={t.key}>
              <label className="flex cursor-pointer items-center gap-3 px-3 py-2">
                <input
                  type="radio"
                  name="advance-target"
                  checked={t.key === target?.key}
                  onChange={() => {
                    setPicked(t.key);
                    setTyped(null);
                  }}
                />
                <span className="min-w-0">
                  <span className="block truncate">{t.label}</span>
                  <span className="block text-xs text-muted-foreground tabular-nums">
                    {t.detail}
                    {formatTk(t.due)} due
                  </span>
                </span>
              </label>
            </li>
          ))}
        </ul>
      </fieldset>
      <div className="flex flex-col gap-1.5 sm:w-1/2">
        <Label htmlFor="ua_amount">Amount (৳)</Label>
        <NumericInput
          id="ua_amount"
          allowDecimal
          decimalPlaces={2}
          value={typed ?? (fits > 0 ? String(fits) : "")}
          onChange={(e) => setTyped(e.target.value)}
        />
      </div>
      {tried && problem && <Alert>{problem}</Alert>}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={use.isPending}>
          {use.isPending && <Loader2 className="animate-spin" />}
          Use {value > 0 ? formatTk(value) : "advance"}
        </Button>
      </DialogFooter>
    </form>
  );
}
