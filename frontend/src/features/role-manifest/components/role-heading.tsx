import { useMatch } from "react-router";

import { RoleBreadcrumbs } from "@/components/breadcrumbs";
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
      <RoleBreadcrumbs roleRef={roleRef} />
      <PageHeading title={roleRef.role}>
        {onCatalog ? roleRef.role : <CatalogLink>{roleRef.role}</CatalogLink>}
      </PageHeading>
    </div>
  );
}
