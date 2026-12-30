import { useGetData } from "@/lib/api";

type HouseBatch = { id: string; batch_code: string; status: "RUNNING" | "SOLD" | "CLOSED" };

/** The batch a use in this house on this farm day is charged to. Asked from the server, which decides it the same
 *  way when the use is saved -- so the forms don't send a batch, and what they show is what happens. */
export function useBatchInHouse(houseId: string, day: string) {
  const enabled = !!houseId && !!day;
  const { data, isError } = useGetData<{ batch: HouseBatch | null }>(
    `/houses/${houseId}/batch-on?date=${day}`,
    ["house-batch-on", houseId, day],
    { enabled }
  );
  const batch = data?.batch ?? null;
  const closed = batch?.status === "CLOSED";
  const code = batch?.batch_code ?? "";
  const note = !enabled || isError
    ? null
    : !data
      ? "Checking which batch was here…"
      : closed
        ? `Batch ${code} had this house on that day and is closed, so nothing more can be charged to it.`
        : batch
          ? `Charged to batch ${code}`
          : "No batch was in this house on that day, so it's recorded without one.";
  return { closed, note };
}
