import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FarmAccountSelect } from "@/components/shared/farm-account-select";
import { NumericInput } from "@/components/utils/NumaricInput";
import { usePostData } from "@/lib/api";
import { farmToday } from "@/lib/farm-day";
import { formatTk } from "@/lib/utils";
import { useRefreshCustomerMoney } from "@/pages/customers/use-refresh-customer-money";

type Props = { customerId: string; customerName: string; advance: number; open: boolean; onOpenChange: (open: boolean) => void };

/** Money the farm gives back out of the advance a customer holds. */
export function CustomerRefundDialog(props: Props) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Give back advance to {props.customerName}</DialogTitle>
          <DialogDescription>You hold an advance of {formatTk(props.advance)} for them. Record what you gave back.</DialogDescription>
        </DialogHeader>
        {props.open && <RefundForm {...props} />}
      </DialogContent>
    </Dialog>
  );
}

function RefundForm({ customerId, customerName, advance, onOpenChange }: Props) {
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(farmToday());
  const [account, setAccount] = useState("");
  const [ref, setRef] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const refresh = useRefreshCustomerMoney();
  const refund = usePostData<unknown, Record<string, unknown>>(`/customers/${customerId}/refunds`, ["customers"]);
  const value = Number(amount) || 0;

  const save = () => {
    if (value <= 0) return setProblem("Enter the amount given back.");
    if (value > advance) return setProblem(`You hold an advance of ${formatTk(advance)} for them.`);
    if (!account) return setProblem("Select the account it was paid from.");
    setProblem(null);
    void refund.mutate(
      { amount: value, payment_date: date, instrument_id: account, ...(ref.trim() && { transaction_ref: ref.trim() }) },
      {
        onSuccess: () => {
          refresh();
          toast.success(`${formatTk(value)} given back to ${customerName}`);
          onOpenChange(false);
        },
        onError: (error) => toast.error(error.message),
      }
    );
  };

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="cr_amount">Amount (৳)</Label>
          <NumericInput id="cr_amount" allowDecimal decimalPlaces={2} value={amount} onChange={(e) => setAmount(e.target.value)} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="cr_date">Date</Label>
          <Input id="cr_date" type="date" required max={farmToday()} value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="cr_account">Paid from</Label>
          <FarmAccountSelect id="cr_account" value={account} onChange={setAccount} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="cr_ref">Transaction ref (optional)</Label>
          <Input id="cr_ref" value={ref} onChange={(e) => setRef(e.target.value)} />
        </div>
      </div>
      {problem && <Alert>{problem}</Alert>}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
          Cancel
        </Button>
        <Button type="submit" disabled={refund.isPending}>
          {refund.isPending && <Loader2 className="animate-spin" />}
          Give back
        </Button>
      </DialogFooter>
    </form>
  );
}
