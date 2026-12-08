import { createContext, use } from "react";

import type { RoleRef } from "@/config/paths";

/**
 * What the links of the catalog need: the role for the pages of its declarations, and the query, which keeps the
 * manifest. The catalog reads the location once for all its links: a click on an anchor changes only the hash.
 */
export interface CatalogLinks {
  readonly role: RoleRef;
  readonly search: string;
}

export const CatalogLinksContext = createContext<CatalogLinks | null>(null);

export function useCatalogLinks(): CatalogLinks {
  const links = use(CatalogLinksContext);
  if (links === null) {
    throw new Error("useCatalogLinks must be used within CatalogLinksContext");
  }
  return links;
}
