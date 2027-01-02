import { bagSize, formatStock } from "@/pages/inventory/stock-qty";
import type { Item } from "@/pages/inventory/types";
import type { DayRow, FeedDay } from "@/pages/batches/tabs/weekly";

export type Amounts = { used: number; in_use: number; in_use_units: number; allocated: number; cost: number | null };
export type HouseRow = Amounts & { house_id: string; house_name: string };
export type ItemRow = Amounts & {
  item_id: string;
  item_name: string;
  category: string;
  unit: string;
  itemUnits: Item["itemUnits"];
  non_depleting: boolean;
  unit_cost: number | null;
  houses: HouseRow[];
};

/** GET /analytics/batches/:id/stock */
export type BatchStock = {
  items: ItemRow[];
  stays: { house_id: string; house_name: string; from: string; to: string }[];
  total_cost: number;
  uncosted_items: string[];
  daily: DayRow[];
  /** Feed and birds per day in each house the batch was fed in. */
  feed_by_house: { house_id: string; house_name: string; daily: FeedDay[] }[];
  /** used_kg is null when the feed has no kg conversion, so it can't join the kg totals. */
  feed_items: { item_id: string; used_kg: number | null; first_day: number; last_day: number }[];
  /** Unused feed: in this batch's houses, and in the warehouses (shared by every batch). null once sold. */
  feed_stock: { houses_kg: number; warehouse_kg: number } | null;
};

/** Feed totals are kg across every feed item; they read in bags of this batch's feed (all 50 kg today). */
export function feedFormat(items: ItemRow[]) {
  const bagItem = items.find((i) => i.category === "FEED" && i.unit === "KG" && bagSize(i) > 0);
  const size = bagItem ? bagSize(bagItem) : 1;
  return {
    /** kg per plotted unit, and that unit's name. */
    size,
    unit: bagItem ? "bags" : "kg",
    text: (kg: number) =>
      bagItem ? formatStock(Math.round(kg * 10) / 10, bagItem) : `${Math.round(kg).toLocaleString()} kg`,
  };
}
