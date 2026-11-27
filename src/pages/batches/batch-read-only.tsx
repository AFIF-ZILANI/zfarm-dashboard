import { Lock } from "lucide-react";
import type { BatchStatus } from "@/pages/batches/types";

/** Shown where a "Log …" button would be once a batch is sold or closed: the birds are gone, so new
 *  day-to-day records don't belong to it. Says why instead of offering a form that makes no sense. */
export function BatchReadOnly({ status }: { status: BatchStatus }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
      <Lock className="size-3.5" aria-hidden />
      {status === "SOLD" ? "Batch sold, no new records" : "Batch closed, read only"}
    </span>
  );
}
