import { useState } from "react";

/**
 * Page state for a server-paged table. Pass the filters as a string (the query before paging is added):
 * when they change, the page goes back to 1 -- page 7 of the old filter may not exist in the new one.
 */
export function usePaging(filterKey: string, initialSize = 20) {
  const [page, setPage] = useState(1);
  const [pageSize, setSize] = useState(initialSize);
  const [lastKey, setLastKey] = useState(filterKey);
  if (lastKey !== filterKey) {
    setLastKey(filterKey);
    setPage(1);
  }
  const setPageSize = (size: number) => {
    setSize(size);
    setPage(1);
  };
  return { page, pageSize, setPage, setPageSize };
}
