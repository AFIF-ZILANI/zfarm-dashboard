import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NumericInput } from "@/components/utils/NumaricInput";
import { usePostData } from "@/lib/api";
import { useClientKey } from "@/lib/use-client-key";
import { farmToday } from "@/lib/farm-day";
import { formatDate, formatTk, toCents } from "@/lib/utils";
import { useFormatStock } from "@/pages/inventory/use-format-stock";
import { useUnitLabel } from "@/pages/inventory/use-unit-label";
import { MoneyBackFields } from "@/pages/sales/money-back-fields";
import {
  NO_CHOICE,
  asksMoneyBack,
  leftToReturn,
  moneyBackBody,
  moneyBackExcess,
  moneyBackReady,
  returnCredit,
  type MoneyBackChoice,
} from "@/pages/sales/return-math";
import { useRefreshAfterReturn } from "@/pages/sales/use-refresh-after-return";
import type { SaleDetail } from "@/pages/sales/types";

type Props = { sale: SaleDetail; open: boolean; onOpenChange: (open: boolean) => void };
type Line = SaleDetail["items"][number];

/** Part of a sale coming back: stock goes back where it left from, the sale is credited, and money already
 * paid beyond what was still owed is refunded or kept as the customer's advance. */
export function ReturnSaleDialog(props: Props) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Return items</DialogTitle>
          <DialogDescription>Say what came back. The stock goes back and the sale is credited for it.</DialogDescription>
        </DialogHeader>
        {props.open && <ReturnForm {...props} />}
      </DialogContent>
    </Dialog>
  );
}

function ReturnForm({ sale, onOpenChange }: Props) {
  const coded = sale.kind === "CODED";
  const fmt = useFormatStock();
  const unitLabel = useUnitLabel();
  const refresh = useRefreshAfterReturn();
  const send = usePostData<unknown, Record<string, unknown>>(`/sales/${sale.id}/returns`, ["sales"]);
  // ReturnForm mounts only while the dialog is open, so each opening is one attempt: a failed save retries with the
  // same key, and nothing renews it -- the next opening gets a fresh one.
  const clientKey = useClientKey();

  const [qty, setQty] = useState<Record<string, string>>({}); // bought / farm-made lines: how much came back
  const [unscanned, setUnscanned] = useState<Record<string, string>>({}); // QR lines: packs not yet scanned to drop
  const [bottles, setBottles] = useState<Set<string>>(new Set()); // QR lines: scanned bottles brought back
  const [date, setDate] = useState(farmToday());
  const [reason, setReason] = useState("");
  const [moneyBack, setMoneyBack] = useState<MoneyBackChoice>(NO_CHOICE);
  // The server wanted to know how money goes back although the preview below saw none to give back.
  const [asked, setAsked] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const lines = sale.items.filter((l) => leftToReturn(l) > 0);
  const soldOn = (l: Line) => sale.bottles.filter((b) => b.line_id === l.id);
  // Packs of the line that no bottle has been scanned onto yet: the only ones that can be dropped without a bottle.
  const notScanned = (l: Line) => Math.max(0, leftToReturn(l) - soldOn(l).length);
  const packs = (l: Line) => Number(unscanned[l.id]) || 0;
  const back = (l: Line) => (coded ? soldOn(l).filter((b) => bottles.has(b.id)).length + packs(l) : Number(qty[l.id]) || 0);
  const tooMuch = (l: Line) => (coded ? packs(l) > notScanned(l) : back(l) > leftToReturn(l) + 0.0005);

  const credit = returnCredit(sale, Object.fromEntries(lines.map((l) => [l.id, back(l)])));
  const due = Number(sale.due);
  // What the sale still owes soaks up the credit first; the rest was paid and has to go back.
  const excess = moneyBackExcess(credit, due);
  const askMoneyBack = excess > 0 || asked;
  const ready =
    lines.some((l) => back(l) > 0) &&
    !lines.some(tooMuch) &&
    reason.trim() !== "" &&
    date !== "" &&
    (!askMoneyBack || moneyBackReady(moneyBack));

  const toggle = (id: string, on: boolean) =>
    setBottles((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  const save = () => {
    setProblem(null);
    const body = {
      client_key: clientKey.key,
      return_date: date,
      reason: reason.trim(),
      lines: lines
        .filter((l) => back(l) > 0)
        .map((l) => {
          if (!coded) return { sale_item_id: l.id, quantity: Number(qty[l.id]) };
          const ids = soldOn(l)
            .filter((b) => bottles.has(b.id))
            .map((b) => b.id);
          return { sale_item_id: l.id, ...(ids.length > 0 && { bottle_ids: ids }), ...(packs(l) > 0 && { unscanned: packs(l) }) };
        }),
      ...(askMoneyBack && { money_back: moneyBackBody(moneyBack) }),
    };
    void send.mutate(body, {
      onSuccess: () => {
        refresh();
        toast.success(`Return recorded. ${formatTk(credit)} credited to the sale.`);
        onOpenChange(false);
      },
      // The server's own words (the account is inactive, the sale is cancelled, ...) say what to do next.
      onError: (error) => {
        if (asksMoneyBack(error)) setAsked(true);
        setProblem(error.message);
      },
    });
  };

  return (
    <form
      className="flex max-h-[70vh] flex-col gap-4 overflow-y-auto pr-1"
      onSubmit={(e) => {
        e.preventDefault();
        if (ready && !send.isPending) save();
      }}
    >
      <ul className="divide-y rounded-lg border text-sm">
        {lines.map((l) => {
          const unit = l.unit ?? l.item.unit;
          const left = leftToReturn(l);
          return (
            <li key={l.id} className="flex flex-col gap-2 px-3 py-2.5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-medium">{l.item.name}</span>
                <span className="text-xs text-muted-foreground tabular-nums">
                  Left to return: {coded ? `${left} ${l.unit ? unitLabel(l.unit).toLowerCase() : "packs"}` : fmt.entered(left, unit, l.item.id)}
                </span>
              </div>
              {coded ? (
                <>
                  {soldOn(l).length > 0 && (
                    <div className="flex flex-col gap-1.5">
                      <span className="text-xs text-muted-foreground">Scanned packs that came back</span>
                      {soldOn(l).map((b) => (
                        <label key={b.id} className="flex cursor-pointer items-center gap-2.5">
                          <Checkbox checked={bottles.has(b.id)} onCheckedChange={(on) => toggle(b.id, on)} />
                          <span className="tabular-nums">…{b.id.slice(-7)}</span>
                          <span className="text-xs text-muted-foreground">
                            {Number(b.size)} {unitLabel(b.unit).toLowerCase()}, scanned {formatDate(b.sold_at)}
                          </span>
                        </label>
                      ))}
                    </div>
                  )}
                  {notScanned(l) > 0 && (
                    <div className="flex flex-col gap-1.5 sm:w-1/2">
                      <Label htmlFor={`un_${l.id}`} className="text-xs text-muted-foreground">
                        Packs not yet scanned to drop (up to {notScanned(l)})
                      </Label>
                      <NumericInput
                        id={`un_${l.id}`}
                        allowZero
                        value={unscanned[l.id] ?? ""}
                        onChange={(e) => setUnscanned((p) => ({ ...p, [l.id]: e.target.value }))}
                        aria-invalid={tooMuch(l)}
                      />
                    </div>
                  )}
                </>
              ) : (
                <div className="flex flex-col gap-1.5 sm:w-1/2">
                  <Label htmlFor={`qty_${l.id}`} className="text-xs text-muted-foreground">
                    Came back ({unitLabel(unit).toLowerCase()})
                  </Label>
                  <NumericInput
                    id={`qty_${l.id}`}
                    allowDecimal
                    decimalPlaces={3}
                    value={qty[l.id] ?? ""}
                    onChange={(e) => setQty((p) => ({ ...p, [l.id]: e.target.value }))}
                    aria-invalid={tooMuch(l)}
                  />
                </div>
              )}
              {tooMuch(l) && (
                <p className="text-xs text-destructive">
                  {coded ? `Only ${notScanned(l)} packs not yet scanned are left.` : `Only ${fmt.entered(left, unit, l.item.id)} is left to return.`}
                </p>
              )}
            </li>
          );
        })}
      </ul>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="rt_date">Return date</Label>
          <Input id="rt_date" type="date" required min={sale.sale_date.slice(0, 10)} max={farmToday()} value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="rt_reason">Why did it come back?</Label>
          <Input id="rt_reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Wrong item, damaged, ..." />
        </div>
      </div>

      <div className="rounded-lg bg-muted/50 px-3 py-2.5 text-sm tabular-nums">
        <p>
          Credit to the sale: <span className="font-semibold">{formatTk(credit)}</span>
        </p>
        <p className="text-xs text-muted-foreground">
          {excess > 0
            ? `The sale still owes ${formatTk(due)}, so ${formatTk(excess)} of this was already paid.`
            : `Takes it off what the sale still owes (${formatTk(due)} now, ${formatTk(Math.max(0, toCents(due - credit)))} after).`}
        </p>
      </div>

      {askMoneyBack && <MoneyBackFields amount={excess} hasCustomer={!!sale.customer_id} value={moneyBack} onChange={setMoneyBack} />}

      {problem && <Alert title="Couldn't record the return">{problem}</Alert>}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
          Cancel
        </Button>
        <Button type="submit" disabled={!ready || send.isPending}>
          {send.isPending && <Loader2 className="animate-spin" />}
          Record return
        </Button>
      </DialogFooter>
    </form>
  );
}
