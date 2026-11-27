import { useAllRows } from "@/lib/api";
import type { LookupRow } from "@/pages/settings/lookup-types";

/** Active vaccine purposes (Gumboro, Ranikhet...), managed in Settings → Vaccine templates. */
export function useVaccinePurposes() {
  const { data } = useAllRows<LookupRow>("/vaccine-purposes?active=true");
  return data?.results ?? [];
}
