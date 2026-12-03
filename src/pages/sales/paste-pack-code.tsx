import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { usePostData } from "@/lib/api";
import { parsePackCode } from "@/pages/sales/pack-code";
import { useRefreshAfterReturn } from "@/pages/sales/use-refresh-after-return";

type ScanResult = { item_name: string; scanned: number; quantity: number; sale_done: boolean };

/**
 * Marks a pack sold by its QR code, for when no phone is at hand: the admin pastes the code from the label and the
 * server runs the very scan the phone does (POST /sale-scans/:id/scan) -- same checks, same stock-out.
 */
export function PastePackCode({ saleId }: { saleId: string }) {
  const [value, setValue] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const refresh = useRefreshAfterReturn();
  const scan = usePostData<ScanResult, { stock_unit_id: string }>(`/sale-scans/${saleId}/scan`, ["sale-scans"]);

  const submit = () => {
    const code = parsePackCode(value);
    if (!code) {
      setProblem("That isn't a pack code. Copy the whole code from the label and paste it here.");
      return;
    }
    setProblem(null);
    return scan.mutate(
      { stock_unit_id: code },
      {
        onSuccess: (r) => {
          setValue("");
          refresh();
          toast.success(
            r.sale_done ? `${r.item_name}: all packs marked sold` : `${r.item_name}: ${r.scanned} of ${r.quantity} marked sold`
          );
          input.current?.focus();
        },
        onError: (e) => setProblem(e.message),
      }
    );
  };

  return (
    <form
      className="mt-3 flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <label htmlFor="pack-code" className="text-sm font-medium">
        Mark a pack sold by its code
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input
          id="pack-code"
          ref={input}
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            if (problem) setProblem(null);
          }}
          placeholder="Paste the pack's QR code"
          autoComplete="off"
          spellCheck={false}
          className="font-mono text-sm"
          aria-invalid={problem ? true : undefined}
          aria-describedby={problem ? "pack-code-problem" : undefined}
        />
        <Button type="submit" disabled={scan.isPending || value.trim() === ""}>
          {scan.isPending ? "Marking…" : "Mark sold"}
        </Button>
      </div>
      {problem && (
        <p id="pack-code-problem" role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      )}
    </form>
  );
}
