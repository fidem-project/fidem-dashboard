import { Suspense } from "react";

import { HeadedSection } from "@/components/headed-section";
import { useManifest } from "@/entities/manifest/manifest-context";
import { LoadCharts } from "@/entities/metrics/components/load-charts";
import type { InstanceLoad, OperationLoad, TimedLoad } from "@/entities/metrics/instance-load";
import { HISTORY_SECONDS } from "@/entities/metrics/load-history";
import { LOAD_PERIOD_SECONDS } from "@/entities/metrics/metrics-series";
import { LoadFigures } from "@/features/load/components/load-figures";
import { OperationTable } from "@/features/load/components/operation-table";

const PERIOD_SECONDS = LOAD_PERIOD_SECONDS.toString();
const HISTORY_MINUTES = (HISTORY_SECONDS / 60).toString();

/**
 * The figures over the period, the charts over the history, then the operations over the period: the table of a large
 * app is long and would push the charts off the screen. The table shows the names as text until the manifest of the
 * hash loads, then links them to their pages.
 *
 * Without the load of the period, as for a role whose instances are gone, only the charts remain.
 */
export function LoadView({
  load,
  history,
  hash,
  instanceCount,
}: {
  load: InstanceLoad | null;
  history: readonly TimedLoad[];
  hash: string | null;
  /** The instances the load adds up, for the load of a role. */
  instanceCount?: number;
}) {
  return (
    <>
      {load !== null && (
        <HeadedSection title={`Last ${PERIOD_SECONDS} seconds`}>
          <LoadFigures load={load} instanceCount={instanceCount} />
        </HeadedSection>
      )}
      {history.length > 0 && (
        <HeadedSection title={`Last ${HISTORY_MINUTES} minutes`}>
          <LoadCharts history={history} />
        </HeadedSection>
      )}
      {load !== null && (
        <HeadedSection title={`Operations, last ${PERIOD_SECONDS} seconds`}>
          <LinkedOperationTable operations={load.operations} hash={hash} />
        </HeadedSection>
      )}
    </>
  );
}

function LinkedOperationTable({ operations, hash }: { operations: readonly OperationLoad[]; hash: string | null }) {
  const unlinkedTable = <OperationTable operations={operations} manifest={null} />;
  if (hash === null) {
    return unlinkedTable;
  }
  return (
    <Suspense fallback={unlinkedTable}>
      <ManifestOperationTable operations={operations} hash={hash} />
    </Suspense>
  );
}

/** Suspends until the manifest loads. A manifest the server does not have leaves the names as text. */
function ManifestOperationTable({ operations, hash }: { operations: readonly OperationLoad[]; hash: string }) {
  const result = useManifest(hash);
  return <OperationTable operations={operations} manifest={result.kind === "loaded" ? result.manifest : null} />;
}
