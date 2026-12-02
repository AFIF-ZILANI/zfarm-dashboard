import { useState } from "react";

/**
 * One uuid per form, sent as `client_key` so the server saves a request once even if it arrives twice (double click,
 * retry after a dropped answer). Call `renew()` only after a save succeeded: a failed save must retry with the same key.
 */
export function useClientKey() {
  const [key, setKey] = useState(() => crypto.randomUUID());
  return { key, renew: () => setKey(crypto.randomUUID()) };
}
