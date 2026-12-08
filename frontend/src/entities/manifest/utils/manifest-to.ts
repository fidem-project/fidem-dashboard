import type { To } from "react-router";

import { declarationPath, type PagedDeclaration, rolePath } from "@/config/paths";
import type { ManifestLinks } from "@/entities/manifest/hooks/manifest-links";
import { anchorId, type EntryKind } from "@/entities/manifest/utils/anchor";

// The places of the pages of the role, on the manifest of the current page: a link keeps it.

/** The catalog, or a place in it: an entry or a section. */
export function catalogTo({ role, search }: ManifestLinks, anchor = ""): To {
  return { pathname: rolePath(role), search, hash: anchor };
}

export function catalogEntryTo(links: ManifestLinks, kind: EntryKind, name: string): To {
  return catalogTo(links, anchorId(kind, name));
}

/** The page of a command, a query, an event or an effect, or a place on it, such as a handler of an event. */
export function declarationTo({ role, search }: ManifestLinks, kind: PagedDeclaration, name: string, anchor = ""): To {
  return { pathname: declarationPath(role, kind, name), search, hash: anchor };
}
