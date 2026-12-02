import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { FarmAccountSelect } from "@/components/shared/farm-account-select";
import { NumericInput } from "@/components/utils/NumaricInput";
import { useGetData, usePostData } from "@/lib/api";
import { farmToday } from "@/lib/farm-day";
import { useClientKey } from "@/lib/use-client-key";
import { formatTk } from "@/lib/utils";
import type { CustomerDues } from "@/pages/customers/customer-money-types";
import { useRefreshCustomerMoney } from "@/pages/customers/use-refresh-customer-money";
import { SplitFields } from "@/pages/party-money/split-fields";
import { useSplit } from "@/pages/party-money/use-split";

type Props = { customerId: string; customerName: string; open: boolean; onOpenChange: (open: boolean) => void };

export function ReceivePaymentDialog({ customerId, customerName, open, onOpenChange }: Props) {
  const { data: dues, error } = useGetData<CustomerDues>(`/customers/${customerId}/dues`, ["customers", customerId, "dues"], {
    enabled: open,
    staleTime: 0,
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Receive from {customerName}</DialogTitle>
          <DialogDescription>
            Enter what they hand over. It clears the oldest dues first, and anything left over is kept as an advance.
          </DialogDescription>
        </DialogHeader>
        {error ? (
          <Alert title="Couldn't load what's owed">{error.message}</Alert>
        ) : dues ? (
          <ReceiveForm customerId={customerId} customerName={customerName} dues={dues} onDone={() => onOpenChange(false)} />
        ) : (
          <Skeleton className="h-64 w-full" />
        )}
      </DialogContent>
    </Dialog>
  );
}

function ReceiveForm({ customerId, customerName, dues, onDone }: { customerId: string; customerName: string; dues: CustomerDues; onDone: () => void }) {
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(farmToday());
  const [account, setAccount] = useState("");
  const [ref, setRef] = useState("");
  const [note, setNote] = useState("");
  const [tried, setTried] = useState(false);
  // One key per open dialog. Closing after a save leaves it alone: renewing then would let a late second click save twice.
  // Renew only if this form ever stays open for another entry.
  const clientKey = useClientKey();

  const total = Number(amount) || 0;
  const split = useSplit(total, dues, "customer");
  const { owed, left: advance } = split;
  const problem = total <= 0 ? "Enter the amount received." : (split.problem ?? (account ? null : "Select the account it was received into."));

  const refresh = useRefreshCustomerMoney();
  const receive = usePostData<unknown, Record<string, unknown>>(`/customers/${customerId}/payments`, ["customers"]);
  const save = () => {
    setTried(true);
    if (problem) return;
    void receive.mutate(
      {
        client_key: clientKey.key,
        amount: total,
        payment_date: date,
        instrument_id: account,
        ...(ref.trim() && { transaction_ref: ref.trim() }),
        ...(note.trim() && { note: note.trim() }),
        split: split.body,
      },
      {
        onSuccess: () => {
          refresh();
          toast.success(
            advance > 0
              ? `${formatTk(total)} received from ${customerName}, ${formatTk(advance)} kept as an advance`
              : `${formatTk(total)} received from ${customerName}`
          );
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
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <Label htmlFor="rp_amount">Amount (৳)</Label>
            {owed > 0 && (
              <button
                type="button"
                className="text-xs font-medium text-primary underline-offset-4 hover:underline"
                onClick={() => {
                  split.reset();
                  setAmount(String(owed));
                }}
              >
                Receive all {formatTk(owed)}
              </button>
            )}
          </div>
          <NumericInput id="rp_amount" allowDecimal decimalPlaces={2} value={amount} onChange={(e) => setAmount(e.target.value)} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="rp_date">Date</Label>
          <Input id="rp_date" type="date" required max={farmToday()} value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
      </div>

      {owed > 0 ? (
        <SplitFields dues={dues} split={split} party="customer" />
      ) : (
        <p className="rounded-lg border bg-muted/40 px-3 py-2 text-sm">Nothing is due, so all of this is an advance.</p>
      )}
      {advance > 0 && (
        <p className="text-sm">
          <span className="font-medium tabular-nums">{formatTk(advance)}</span> is kept as an advance, used on their next sales.
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="rp_account">Received into</Label>
          <FarmAccountSelect id="rp_account" value={account} onChange={setAccount} invalid={tried && !account} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="rp_ref">Transaction ref (optional)</Label>
          <Input id="rp_ref" placeholder="Cheque no., bKash TrxID…" value={ref} onChange={(e) => setRef(e.target.value)} />
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="rp_note">Note (optional)</Label>
        <Input id="rp_note" value={note} onChange={(e) => setNote(e.target.value)} />
      </div>

      {tried && problem && <Alert>{problem}</Alert>}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={receive.isPending}>
          {receive.isPending && <Loader2 className="animate-spin" />}
          Receive {total > 0 ? formatTk(total) : "payment"}
        </Button>
      </DialogFooter>
    </form>
  );
}
