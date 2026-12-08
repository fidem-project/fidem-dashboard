import type { ReactNode } from "react";
import { Link } from "react-router";

import { declarationPath, type PagedDeclaration } from "@/config/paths";
import { useManifestLinks } from "@/entities/manifest/hooks/manifest-links";

/** A link to the page of a command, a query, an event or an effect, on the manifest of the current page. */
export function DeclarationLink({
  kind,
  name,
  anchor = "",
  children,
}: {
  kind: PagedDeclaration;
  name: string;
  /** A place on the page, such as a handler of an event. */
  anchor?: string;
  children: ReactNode;
}) {
  const { role, search } = useManifestLinks();
  return (
    <Link
      to={{ pathname: declarationPath(role, kind, name), search, hash: anchor }}
      className="underline underline-offset-4"
    >
      {children}
    </Link>
  );
}
