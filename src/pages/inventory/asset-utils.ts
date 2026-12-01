import type { Asset } from "@/pages/inventory/types";

/** Cost not yet charged to any batch. */
export function bookValue(asset: Asset): number {
  return parseFloat(asset.book.remaining);
}

/** Where the asset is charged from, in the words the farm uses. */
export function assetWhere(asset: Asset): string {
  if (asset.farm_wide) return "Whole farm";
  return asset.house?.name ?? "In warehouse";
}

/** Months of life used so far (batch days + idle days): 6, 6.5. */
export function monthsUsed(asset: Asset): number {
  return parseFloat(asset.book.used_months);
}

/** "1 month", "6.5 months". */
export const months = (n: number) => `${n} ${n === 1 ? "month" : "months"}`;

/** 0-100, how much of the cost has been charged (batches + idle). */
export function chargedPct(asset: Asset): number {
  const cost = parseFloat(asset.purchase_cost);
  return cost > 0 ? Math.min(100, (parseFloat(asset.book.charged) / cost) * 100) : 0;
}
