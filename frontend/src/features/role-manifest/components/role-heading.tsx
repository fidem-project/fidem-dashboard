import { Link, useMatch } from "react-router";

import { PageHeading } from "@/components/page-heading";
import { ROLE_PATH, type RoleRef } from "@/config/paths";
import { CatalogLink } from "@/entities/manifest/components/catalog-link";

/**
 * The name of the role under the way back to its application and version. Away from the catalog the name leads back to
 * it, on the same manifest.
 */
export function RoleHeading({ roleRef }: { roleRef: RoleRef }) {
  const onCatalog = useMatch(ROLE_PATH) !== null;
  return (
    <div className="flex flex-col gap-1">
      <nav aria-label="Breadcrumbs">
        <ol className="text-muted-foreground flex flex-wrap gap-x-2 text-sm">
          <li>
            <Link to="/" className="underline underline-offset-4">
              Applications
            </Link>
          </li>
          <li className="before:mr-2 before:content-['/']">{roleRef.app}</li>
          <li className="before:mr-2 before:content-['/']">{roleRef.version}</li>
        </ol>
      </nav>
      <PageHeading title={roleRef.role}>
        {onCatalog ? roleRef.role : <CatalogLink>{roleRef.role}</CatalogLink>}
      </PageHeading>
    </div>
  );
}
