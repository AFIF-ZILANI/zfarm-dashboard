import { useSearchParams } from "react-router";

/**
 * useState for a list filter, kept in the URL (?status=SOLD): coming back to the list keeps it, and a
 * filtered view can be bookmarked or sent. The default value stays out of the URL. Replaces the history
 * entry rather than adding one, so Back still leaves the page instead of undoing filters one by one.
 */
export function useUrlState<T extends string = string>(key: string, fallback: NoInfer<T>): [T, (value: T) => void] {
  const [params, setParams] = useSearchParams();
  const value = (params.get(key) as T | null) ?? fallback;
  const set = (next: T) =>
    setParams(
      (prev) => {
        const out = new URLSearchParams(prev);
        if (next === fallback) out.delete(key);
        else out.set(key, next);
        return out;
      },
      { replace: true },
    );
  return [value, set];
}
