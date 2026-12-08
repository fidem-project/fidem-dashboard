import { useState } from "react";
import { useSearchParams } from "react-router";

import { MANIFEST_PARAM } from "@/config/paths";
import { defaultManifestHash } from "@/entities/registry/registry-tree";
import type { Role } from "@/protocol.gen";

/**
 * The hash of the manifest the role page shows: the one in the address, otherwise the default one, which has the most
 * instances. The default is pinned once known: a rolling update moves it to the new code, and the page keeps the code
 * it shows until the user picks another manifest.
 */
export function useManifestHash(role: Role | undefined): string | null {
  const [searchParams] = useSearchParams();
  const requestedHash = searchParams.get(MANIFEST_PARAM);
  const defaultHash = role === undefined ? undefined : defaultManifestHash(role);
  const [pinnedHash, setPinnedHash] = useState<string | null>(null);
  if (requestedHash === null && pinnedHash === null && defaultHash !== undefined) {
    setPinnedHash(defaultHash);
  }
  return requestedHash ?? pinnedHash;
}
