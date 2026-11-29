import type { PaymentKind } from "@/pages/payments/types";

/** The Record payment page: for one bill (`kind` + `id`, fixed), or starting on one kind of money (changeable). */
export function recordPaymentPath(kind?: PaymentKind, id?: string): string {
  const q = new URLSearchParams();
  if (kind) q.set("for", kind);
  if (id) q.set("id", id);
  const s = q.toString();
  return `/finance/payments/new${s ? `?${s}` : ""}`;
}
