import { useEffect, useState } from "react";

/** An agent sends a snapshot every second: one that sends none this long after the page opens has no metrics. */
const NO_LOAD_TIMEOUT_MS = 5_000;

/** Whether the page has waited long enough for a snapshot to tell that none comes. */
export function useHasWaitedForLoad(): boolean {
  const [hasWaited, setHasWaited] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => {
      setHasWaited(true);
    }, NO_LOAD_TIMEOUT_MS);
    return () => {
      clearTimeout(timer);
    };
  }, []);
  return hasWaited;
}
