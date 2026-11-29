import { useAllRows } from "@/lib/api";
import { humanizeEnum } from "@/lib/utils";
import type { LookupRow } from "@/pages/settings/lookup-types";
import type { UnitRow } from "@/pages/inventory/types";

/** Every unit, deactivated ones too: past records still name them. */
export function useUnits() {
  const { data } = useAllRows<UnitRow>("/units");
  return data?.results ?? [];
}

/** A unit code as the name it has now. Codes never change, so after a rename the code reads as the old name. */
export function useUnitLabel() {
  const labels = new Map(useUnits().map((u) => [u.code, u.label]));
  return (code: string) => labels.get(code) ?? humanizeEnum(code);
}

/** An item category code as its name in Settings, same reasoning as useUnitLabel. All categories, inactive too. */
export function useCategoryLabel() {
  const { data } = useAllRows<LookupRow>("/item-categories");
  const labels = new Map((data?.results ?? []).map((c) => [c.code, c.label]));
  return (code: string) => labels.get(code) ?? humanizeEnum(code);
}
