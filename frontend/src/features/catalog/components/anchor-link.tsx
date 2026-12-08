import type { ReactNode } from "react";
import { Link } from "react-router";

import { useCatalogLinks } from "@/features/catalog/hooks/catalog-links";

/** A link to an anchor of the page: it keeps the query, so the page stays on the same manifest. */
export function AnchorLink({ id, children }: { id: string; children: ReactNode }) {
  const { search } = useCatalogLinks();
  return (
    <Link to={{ search, hash: id }} className="underline underline-offset-4">
      {children}
    </Link>
  );
}
