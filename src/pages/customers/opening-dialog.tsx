import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NumericInput } from "@/components/utils/NumaricInput";
import { usePatchData } from "@/lib/api";
import { farmToday } from "@/lib/farm-day";
import type { Customer } from "@/pages/customers/types";
import { useRefreshCustomerMoney } from "@/pages/customers/use-refresh-customer-money";

type Props = { customer: Customer; open: boolean; onOpenChange: (open: boolean) => void };

/** What this customer owed the farm before FMS, whose sales were never entered. */
export function OpeningDialog(props: Props) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Owed before FMS</DialogTitle>
          <DialogDescription>
            What {props.customer.profile.name} owed you before FMS, for sales not entered here. It adds no sale and no income.
          </DialogDescription>
        </DialogHeader>
        {props.open && <OpeningForm {...props} />}
      </DialogContent>
    </Dialog>
  );
}

function OpeningForm({ customer, onOpenChange }: Props) {
  const [amount, setAmount] = useState(Number(customer.opening_due) > 0 ? String(Number(customer.opening_due)) : "");
  const [date, setDate] = useState(customer.opening_date?.slice(0, 10) ?? farmToday());
  const [note, setNote] = useState(customer.opening_note ?? "");
  const refresh = useRefreshCustomerMoney();
  const save = usePatchData<unknown, Record<string, unknown>>(`/customers/${customer.id}/opening`, ["customers"]);

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        void save.mutate(
          { opening_due: Number(amount) || 0, opening_date: date, ...(note.trim() && { opening_note: note.trim() }) },
          {
            onSuccess: () => {
              refresh();
              toast.success("Saved what they owed before FMS");
              onOpenChange(false);
            },
            onError: (error) => toast.error(error.message),
          }
        );
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="ob_amount">Amount owed (৳)</Label>
          <NumericInput id="ob_amount" allowDecimal decimalPlaces={2} allowZero value={amount} onChange={(e) => setAmount(e.target.value)} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="ob_date">As of</Label>
          <Input id="ob_date" type="date" required max={farmToday()} value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="ob_note">Note (optional)</Label>
        <Input id="ob_note" placeholder="Page in the old khata, what it was for" value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
          Cancel
        </Button>
        <Button type="submit" disabled={save.isPending}>
          {save.isPending && <Loader2 className="animate-spin" />}
          Save
        </Button>
      </DialogFooter>
    </form>
  );
}
