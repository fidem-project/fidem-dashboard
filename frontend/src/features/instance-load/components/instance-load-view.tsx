import { Suspense } from "react";

import { HeadedSection } from "@/components/headed-section";
import { useManifest } from "@/entities/manifest/manifest-context";
import { type InstanceLoad, LOAD_PERIOD_SECONDS, type OperationLoad } from "@/entities/metrics/instance-load";
import { LoadFigures } from "@/features/instance-load/components/load-figures";
import { OperationTable } from "@/features/instance-load/components/operation-table";

/**
 * The figures and the operations of the instance over the period. The table shows the names as text until the
 * manifest of the instance loads, then links them to their pages.
 */
export function InstanceLoadView({ load, hash }: { load: InstanceLoad; hash: string | null }) {
  const unlinkedTable = <OperationTable operations={load.operations} manifest={null} />;
  return (
    <HeadedSection title={`Last ${LOAD_PERIOD_SECONDS.toString()} seconds`}>
      <LoadFigures load={load} />
      {hash === null ? (
        unlinkedTable
      ) : (
        <Suspense fallback={unlinkedTable}>
          <LinkedOperationTable operations={load.operations} hash={hash} />
        </Suspense>
      )}
    </HeadedSection>
  );
}

/** Suspends until the manifest loads. A manifest the server does not have leaves the names as text. */
function LinkedOperationTable({ operations, hash }: { operations: readonly OperationLoad[]; hash: string }) {
  const result = useManifest(hash);
  return <OperationTable operations={operations} manifest={result.kind === "loaded" ? result.manifest : null} />;
}
