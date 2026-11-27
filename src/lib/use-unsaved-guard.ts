import { useEffect, useRef } from "react";
import { useBlocker } from "react-router";

/**
 * Warns before leaving a form with unsaved work: in-app links/Back (`blocker`, shown with
 * UnsavedChangesDialog) and closing or reloading the tab (the browser's own prompt).
 * Call `allowLeave()` right before navigating away after a successful save -- a ref, because the
 * navigate runs before React re-renders with the form marked clean.
 */
export function useUnsavedGuard(dirty: boolean) {
  const leaving = useRef(false);
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      !leaving.current && dirty && currentLocation.pathname !== nextLocation.pathname
  );

  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!leaving.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  return {
    blocker,
    allowLeave: () => {
      leaving.current = true;
    },
  };
}
