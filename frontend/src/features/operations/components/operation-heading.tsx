import { Link } from "react-router";

import { Crumb, RoleBreadcrumbs } from "@/components/breadcrumbs";
import { PageHeading } from "@/components/page-heading";
import { instanceOperationsPath, type RoleRef } from "@/config/paths";
import { CatalogLink } from "@/entities/manifest/components/catalog-link";
import { OPERATION_KIND_LABELS } from "@/entities/manifest/utils/operation-kind";
import type { OperationSummary } from "@/protocol.gen";

/**
 * The operation under the way back to its instance, whose crumb opens the whole list of its operations. Until the first
 * notification the kind and the name are unknown, so the heading names the number.
 */
export function OperationHeading({
  roleRef,
  instanceId,
  id,
  summary,
}: {
  roleRef: RoleRef;
  instanceId: string;
  id: number;
  summary: OperationSummary | null;
}) {
  return (
    <div className="flex flex-col gap-1">
      <RoleBreadcrumbs roleRef={roleRef}>
        <Crumb>
          <CatalogLink>{roleRef.role}</CatalogLink>
        </Crumb>
        <Crumb>
          <Link
            to={instanceOperationsPath(roleRef, instanceId)}
            className="font-mono underline underline-offset-4 [overflow-wrap:anywhere]"
          >
            {instanceId}
          </Link>
        </Crumb>
      </RoleBreadcrumbs>
      {summary === null ? <PageHeading title={`Operation #${id.toString()}`} /> : <SummaryHeading summary={summary} />}
    </div>
  );
}

/** "Command `transfer`", "Event handler `order_paid.notify`". */
function SummaryHeading({ summary: { kind, name } }: { summary: OperationSummary }) {
  const label = OPERATION_KIND_LABELS[kind];
  const kindTitle = label.charAt(0).toUpperCase() + label.slice(1);
  return (
    <PageHeading title={`${kindTitle} ${name}`}>
      {kindTitle} <code className="font-mono [overflow-wrap:anywhere]">{name}</code>
    </PageHeading>
  );
}
