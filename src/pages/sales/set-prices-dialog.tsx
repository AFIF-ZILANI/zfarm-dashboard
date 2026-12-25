import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { NumericInput } from "@/components/utils/NumaricInput";
import { usePatchData } from "@/lib/api";
import { DISCOUNT_TYPE_LABELS, discountAmount } from "@/lib/discount";
import { formatTk, toCents } from "@/lib/utils";
import { DISCOUNT_TYPES, type DiscountType } from "@/pages/purchases/types";
import type { SaleDetail } from "@/pages/sales/types";

type Props = {
  sale: SaleDetail;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  quantity: (line: SaleDetail["items"][number], q: string) => string;
};

/** Prices for the lines a sale was saved without, plus the overall discount. On save the customer's advance is
 *  used on the sale (docs/superpowers/specs/2026-12-25-price-later-sales-design.md). */
export function SetPricesDialog(props: Props) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Set prices</DialogTitle>
          <DialogDescription>
            Price each line saved without one. Any advance the customer holds is used on this sale.
          </DialogDescription>
        </DialogHeader>
        {props.open && <PricesForm {...props} />}
      </DialogContent>
    </Dialog>
  );
}

function PricesForm({ sale, onOpenChange, quantity }: Props) {
  const queryClient = useQueryClient();
  const send = usePatchData<{ advance_used: string }, Record<string, unknown>>(`/sales/${sale.id}/prices`, ["sales"]);
  const pending = sale.items.filter((l) => l.price_pending);
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [discountType, setDiscountType] = useState<DiscountType | undefined>(undefined);
  const [discountValue, setDiscountValue] = useState("");
  const [problem, setProblem] = useState<string | null>(null);

  const priced = sale.items.reduce((sum, l) => sum + (l.price_pending ? 0 : Number(l.total_price)), 0);
  const newLines = pending.reduce((sum, l) => sum + Number(l.quantity) * (Number(prices[l.id]) || 0), 0);
  const subtotal = toCents(priced + newLines);
  const off = toCents(discountAmount(subtotal, discountType, discountValue === "" ? undefined : Number(discountValue)));
  const total = Math.max(0, toCents(subtotal - off));
  const ready =
    pending.every((l) => Number(prices[l.id]) > 0) && (discountType === undefined) === (discountValue === "");

  const save = () => {
    setProblem(null);
    send.mutate(
      {
        lines: pending.map((l) => ({ id: l.id, unit_price: Number(prices[l.id]) })),
        ...(discountType !== undefined && { discount_type: discountType, discount_value: Number(discountValue) }),
      },
      {
        onSuccess: (res) => {
          void queryClient.invalidateQueries({ queryKey: ["customers"] });
          void queryClient.invalidateQueries({ queryKey: ["analytics"] });
          const used = Number(res.advance_used);
          toast.success(used > 0 ? `Prices set; ${formatTk(used)} of the advance used` : "Prices set");
          onOpenChange(false);
        },
        onError: (error) => setProblem(error.message),
      }
    );
  };

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (ready && !send.isPending) save();
      }}
    >
      <div className="flex flex-col gap-3">
        {pending.map((l) => (
          <div key={l.id} className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{l.item.name}</p>
              <p className="text-xs text-muted-foreground tabular-nums">{quantity(l, l.quantity)}</p>
            </div>
            <div className="flex w-36 flex-col gap-1">
              <Label htmlFor={`price-${l.id}`} className="text-xs text-muted-foreground">
                Unit price (৳)
              </Label>
              <NumericInput
                id={`price-${l.id}`}
                allowDecimal
                decimalPlaces={2}
                value={prices[l.id] ?? ""}
                onChange={(e) => setPrices((p) => ({ ...p, [l.id]: e.target.value }))}
              />
            </div>
          </div>
        ))}
      </div>

      <div className="flex items-center gap-2">
        <Label className="text-xs text-muted-foreground">Overall discount (optional)</Label>
        <Select
          value={discountType ?? ""}
          onValueChange={(v) => {
            setDiscountType((v as DiscountType) || undefined);
            if (!v) setDiscountValue("");
          }}
        >
          <SelectTrigger className="w-32" aria-label="Overall discount type">
            <SelectValue>{(v: DiscountType) => (v ? DISCOUNT_TYPE_LABELS[v] : "None")}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="">None</SelectItem>
            {DISCOUNT_TYPES.map((t) => (
              <SelectItem key={t} value={t}>
                {DISCOUNT_TYPE_LABELS[t]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <NumericInput
          allowDecimal
          decimalPlaces={2}
          disabled={discountType === undefined}
          className="w-24"
          aria-label="Overall discount"
          value={discountValue}
          onChange={(e) => setDiscountValue(e.target.value)}
        />
      </div>

      <div className="rounded-md bg-muted/50 px-3 py-2 text-sm tabular-nums">
        <div className="flex justify-between">
          <span className="text-muted-foreground">New total</span>
          <span className="font-medium">{formatTk(total)}</span>
        </div>
        {off > 0 && (
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>Discount</span>
            <span>−{formatTk(off)}</span>
          </div>
        )}
      </div>

      {problem && <Alert>{problem}</Alert>}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={send.isPending}>
          Cancel
        </Button>
        <Button type="submit" disabled={!ready || send.isPending}>
          {send.isPending && <Loader2 className="animate-spin" />}
          Save prices
        </Button>
      </DialogFooter>
    </form>
  );
}
