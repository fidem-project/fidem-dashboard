import { useEffect, useState } from "react";

import { StatusMessage, StatusRegion } from "@/components/status-message";

/** An agent sends its metrics every second and the state of a subscription at once: one silent this long sends none. */
const SILENCE_TIMEOUT_MS = 5_000;

/**
 * While the data of an agent is awaited, tells that it is on its way for 5 seconds after the page opens, then that it
 * does not come.
 */
export function AwaitedDataStatus({
  isAwaited,
  waiting,
  silence,
}: {
  isAwaited: boolean;
  waiting: string;
  silence: string;
}) {
  const hasWaited = useHasWaited();
  return (
    <>
      <StatusRegion>{isAwaited && hasWaited && <StatusMessage>{silence}</StatusMessage>}</StatusRegion>
      {isAwaited && !hasWaited && <p className="text-muted-foreground">{waiting}</p>}
    </>
  );
}

function useHasWaited(): boolean {
  const [hasWaited, setHasWaited] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => {
      setHasWaited(true);
    }, SILENCE_TIMEOUT_MS);
    return () => {
      clearTimeout(timer);
    };
  }, []);
  return hasWaited;
}
