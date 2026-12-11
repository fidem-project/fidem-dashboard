import { operationPath } from "@/config/paths";
import { WithManifest } from "@/entities/manifest/components/with-manifest";
import { FINISHED_LIMIT, type OperationList } from "@/entities/operations/operation-list";
import { OperationFilterBar } from "@/features/operations/components/operation-filter-bar";
import { OperationTable } from "@/features/operations/components/operation-table";
import { useOperationFilters } from "@/features/operations/hooks/use-operation-filters";
import { listChoices, manifestChoices } from "@/features/operations/utils/operation-choices";
import { matchesFilters } from "@/features/operations/utils/operation-filters";
import { useRoleRef } from "@/hooks/use-role-ref";
import type { Manifest } from "@/protocol.gen";

/**
 * The list of operations with its filters, the newest first. The names are text and the filter offers the names of the
 * list until the manifest of the hash loads, then the names link to their pages and the filter offers the manifest.
 */
export function OperationsView({
  instanceId,
  list,
  hash,
  isConnected,
}: {
  instanceId: string;
  list: OperationList;
  hash: string | null;
  isConnected: boolean;
}) {
  return (
    <WithManifest hash={hash}>
      {(manifest) => (
        <OperationsPanel instanceId={instanceId} list={list} manifest={manifest} isConnected={isConnected} />
      )}
    </WithManifest>
  );
}

function OperationsPanel({
  instanceId,
  list,
  manifest,
  isConnected,
}: {
  instanceId: string;
  list: OperationList;
  manifest: Manifest | null;
  isConnected: boolean;
}) {
  const roleRef = useRoleRef();
  const [filters, setFilters] = useOperationFilters();
  const choices = manifest === null ? listChoices(list.operations) : manifestChoices(manifest);
  const shown = list.operations.filter((operation) => matchesFilters(operation, filters)).toReversed();
  return (
    <div className="flex flex-col gap-4">
      <OperationFilterBar filters={filters} choices={choices} onChange={setFilters} />
      <p className="text-muted-foreground text-sm">Keeps the last {FINISHED_LIMIT} finished operations.</p>
      {shown.length > 0 ? (
        <OperationTable
          operations={shown}
          operationPath={(id) => operationPath(roleRef, instanceId, list.connectedAt, id)}
          manifest={manifest}
          isConnected={isConnected}
        />
      ) : (
        <p className="text-muted-foreground">
          {list.operations.length === 0 ? "No operation has run yet." : "No operations match the filters."}
        </p>
      )}
    </div>
  );
}
