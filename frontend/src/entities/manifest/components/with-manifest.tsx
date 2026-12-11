import { type ReactNode, Suspense } from "react";

import { useManifest } from "@/entities/manifest/manifest-context";
import type { Manifest } from "@/protocol.gen";

/**
 * Renders with the manifest of the hash once it loads, and with `null` until then, without a hash and when the server
 * does not have the manifest: what does not need the manifest shows at once, and its names stay text.
 */
export function WithManifest({
  hash,
  children,
}: {
  hash: string | null;
  children: (manifest: Manifest | null) => ReactNode;
}) {
  if (hash === null) {
    return children(null);
  }
  return (
    <Suspense fallback={children(null)}>
      <LoadedManifest hash={hash}>{children}</LoadedManifest>
    </Suspense>
  );
}

/** Suspends until the manifest loads. */
function LoadedManifest({ hash, children }: { hash: string; children: (manifest: Manifest | null) => ReactNode }) {
  const result = useManifest(hash);
  return children(result.kind === "loaded" ? result.manifest : null);
}
