import { useSearchParams } from "react-router";

// Changes made in the same tick ("Clear filters" resets two) build on each other. React Router's own
// setSearchParams(prev => ...) hands each call the URL as it was, so the second call dropped the first change.
let pending: URLSearchParams | null = null;

/**
 * useState for a list filter, kept in the URL (?status=SOLD): coming back to the list keeps it, and a
 * filtered view can be bookmarked or sent. The default value stays out of the URL. Replaces the history
 * entry rather than adding one, so Back still leaves the page instead of undoing filters one by one.
 */
export function useUrlState<T extends string = string>(key: string, fallback: NoInfer<T>): [T, (value: T) => void] {
  const [params, setParams] = useSearchParams();
  const value = (params.get(key) as T | null) ?? fallback;
  const set = (next: T) => {
    const out = new URLSearchParams(pending ?? window.location.search);
    if (next === fallback) out.delete(key);
    else out.set(key, next);
    if (!pending) queueMicrotask(() => (pending = null));
    pending = out;
    setParams(out, { replace: true });
  };
  return [value, set];
}
