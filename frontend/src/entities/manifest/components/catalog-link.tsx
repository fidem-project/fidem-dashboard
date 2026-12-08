import type { ReactNode } from "react";
import { Link } from "react-router";

import { rolePath } from "@/config/paths";
import { useManifestLinks } from "@/entities/manifest/hooks/manifest-links";
import { anchorId, type EntryKind } from "@/entities/manifest/utils/anchor";

/**
 * A link to the catalog or to its anchor, an entry or a section, from any page of the role and on the same manifest.
 */
export function CatalogLink({ anchor = "", children }: { anchor?: string; children: ReactNode }) {
  const { role, search } = useManifestLinks();
  return (
    <Link to={{ pathname: rolePath(role), search, hash: anchor }} className="underline underline-offset-4">
      {children}
    </Link>
  );
}

/** A link to an entry of the catalog, named in code font. */
export function CatalogEntryLink({ kind, name }: { kind: EntryKind; name: string }) {
  return (
    <CatalogLink anchor={anchorId(kind, name)}>
      <code className="font-mono">{name}</code>
    </CatalogLink>
  );
}
