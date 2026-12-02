import { useQueryClient } from "@tanstack/react-query";
import { useRefreshCustomerMoney } from "@/pages/customers/use-refresh-customer-money";

/** After a return or cancel: stock came back, the sale's money moved, the customer's statement changed. */
export function useRefreshAfterReturn() {
  const queryClient = useQueryClient();
  const refreshMoney = useRefreshCustomerMoney();
  return () => {
    refreshMoney();
    for (const key of ["stock-ledger", "stock-units", "stock-at-location", "items", "warehouses", "houses", "house-stock"])
      void queryClient.invalidateQueries({ queryKey: [key] });
  };
}
