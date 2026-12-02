import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { usePostData } from "@/lib/api";
import { farmToday } from "@/lib/farm-day";
import { formatTk, toCents } from "@/lib/utils";
import { MoneyBackFields } from "@/pages/sales/money-back-fields";
import { NO_CHOICE, asksMoneyBack, moneyBackBody, moneyBackExcess, moneyBackReady, type MoneyBackChoice } from "@/pages/sales/return-math";
import { useRefreshAfterReturn } from "@/pages/sales/use-refresh-after-return";
import type { SaleDetail } from "@/pages/sales/types";

type Props = { sale: SaleDetail; open: boolean; onOpenChange: (open: boolean) => void };

/** Takes back everything still out on the sale and closes it: stock returns, the sale is credited in full, and
 * whatever was paid is refunded or kept as the customer's advance. */
export function CancelSaleDialog(props: Props) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Cancel this sale</DialogTitle>
          <DialogDescription>
            Everything still out comes back to stock and the sale is closed. This can't be undone.
          </DialogDescription>
        </DialogHeader>
        {props.open && <CancelForm {...props} />}
      </DialogContent>
    </Dialog>
  );
}

function CancelForm({ sale, onOpenChange }: Props) {
  const refresh = useRefreshAfterReturn();
  const send = usePostData<unknown, Record<string, unknown>>(`/sales/${sale.id}/cancel`, ["sales"]);
  const [date, setDate] = useState(farmToday());
  const [reason, setReason] = useState("");
  const [moneyBack, setMoneyBack] = useState<MoneyBackChoice>(NO_CHOICE);
  // The server wanted to know how money goes back although the preview below saw none to give back.
  const [asked, setAsked] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  // A cancel credits whatever the returns so far left of the total; what the sale still owed soaks that up first.
  const credit = toCents(Number(sale.total) - Number(sale.returned_total));
  const excess = moneyBackExcess(credit, Number(sale.due));
  const askMoneyBack = excess > 0 || asked;
  const ready = reason.trim() !== "" && date !== "" && (!askMoneyBack || moneyBackReady(moneyBack));

  const save = () => {
    setProblem(null);
    void send.mutate(
      { return_date: date, reason: reason.trim(), ...(askMoneyBack && { money_back: moneyBackBody(moneyBack) }) },
      {
        onSuccess: () => {
          refresh();
          toast.success("Sale cancelled");
          onOpenChange(false);
        },
        onError: (error) => {
          if (asksMoneyBack(error)) setAsked(true);
          setProblem(error.message);
        },
      },
    );
  };

  return (
    <form
      className="flex max-h-[70vh] flex-col gap-4 overflow-y-auto pr-1"
      onSubmit={(e) => {
        e.preventDefault();
        if (ready && !send.isPending) save();
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="cn_date">Cancel date</Label>
          <Input id="cn_date" type="date" required min={sale.sale_date.slice(0, 10)} max={farmToday()} value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="cn_reason">Why is it cancelled?</Label>
          <Input id="cn_reason" value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
      </div>

      {sale.kind === "CODED" && (
        <p className="text-sm text-muted-foreground">Scanned packs go back to stock; packs not yet scanned are dropped.</p>
      )}

      <p className="text-sm tabular-nums">
        Credits the sale <span className="font-semibold">{formatTk(credit)}</span>.
      </p>

      {askMoneyBack && <MoneyBackFields amount={excess} hasCustomer={!!sale.customer_id} value={moneyBack} onChange={setMoneyBack} />}

      {problem && <Alert title="Couldn't cancel the sale">{problem}</Alert>}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
          Keep the sale
        </Button>
        <Button type="submit" variant="destructive" disabled={!ready || send.isPending}>
          {send.isPending && <Loader2 className="animate-spin" />}
          Cancel sale
        </Button>
      </DialogFooter>
    </form>
  );
}
