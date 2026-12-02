import { useQueryClient } from "@tanstack/react-query";

/** After money moves with a customer: their statement, dues and balance, every sale's paid and due, the cash book and figures all change. */
export function useRefreshCustomerMoney() {
  const queryClient = useQueryClient();
  return () => {
    for (const key of ["customers", "sales", "bird-sales", "payments", "payment-instruments", "analytics"]) {
      void queryClient.invalidateQueries({ queryKey: [key] });
    }
  };
}
