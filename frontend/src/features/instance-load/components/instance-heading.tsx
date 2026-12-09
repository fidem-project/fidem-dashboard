import { Crumb, RoleBreadcrumbs } from "@/components/breadcrumbs";
import { PageHeading } from "@/components/page-heading";
import type { RoleRef } from "@/config/paths";
import { CatalogLink } from "@/entities/manifest/components/catalog-link";

/** The ID of the instance under the way back to its role, whose catalog opens on the manifest of the instance. */
export function InstanceHeading({ roleRef, instanceId }: { roleRef: RoleRef; instanceId: string }) {
  return (
    <div className="flex flex-col gap-1">
      <RoleBreadcrumbs roleRef={roleRef}>
        <Crumb>
          <CatalogLink>{roleRef.role}</CatalogLink>
        </Crumb>
      </RoleBreadcrumbs>
      <PageHeading title={instanceId}>
        <span className="font-mono [overflow-wrap:anywhere]">{instanceId}</span>
      </PageHeading>
    </div>
  );
}
