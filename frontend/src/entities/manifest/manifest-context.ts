import { createContext, use, useSyncExternalStore } from "react";

import type { ManifestCache, ManifestResult } from "@/entities/manifest/manifest-cache";

/** The cache lives as long as the app, so the value of the context never changes and rerenders nothing. */
export const ManifestCacheContext = createContext<ManifestCache | null>(null);

/** The manifest with the hash: suspends until the server answers, and loads again once the cache forgets a failure. */
export function useManifest(hash: string): ManifestResult {
  const cache = use(ManifestCacheContext);
  if (cache === null) {
    throw new Error("useManifest must be used within ManifestCacheContext");
  }
  return use(useSyncExternalStore(cache.subscribe, () => cache.get(hash)));
}
