import { useState } from "react";

/**
 * The hash of the manifest the instance runs, or the last one it ran once it is gone: the links of the page keep the
 * code of the shown load. `null` while the hash has never been known.
 */
export function useLastHash(runningHash: string | undefined): string | null {
  const [lastHash, setLastHash] = useState<string | null>(null);
  if (runningHash !== undefined && runningHash !== lastHash) {
    setLastHash(runningHash);
  }
  return runningHash ?? lastHash;
}
