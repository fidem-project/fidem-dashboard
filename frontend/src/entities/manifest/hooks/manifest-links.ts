import { createContext, use } from "react";

import type { RoleRef } from "@/config/paths";

/**
 * Where the links between the pages of a role lead: the role for the paths, and the query, which keeps the manifest.
 * The role layout reads the location once for all the links of the page.
 */
export interface ManifestLinks {
  readonly role: RoleRef;
  readonly search: string;
}

export const ManifestLinksContext = createContext<ManifestLinks | null>(null);

export function useManifestLinks(): ManifestLinks {
  const links = use(ManifestLinksContext);
  if (links === null) {
    throw new Error("useManifestLinks must be used within ManifestLinksContext");
  }
  return links;
}
