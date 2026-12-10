import { Suspense } from "react";

import { HeadedSection } from "@/components/headed-section";
import { useManifest } from "@/entities/manifest/manifest-context";
import { LoadCharts } from "@/entities/metrics/components/load-charts";
import type { InstanceLoad, LoadPoint, OperationLoad } from "@/entities/metrics/instance-load";
import { HISTORY_SECONDS } from "@/entities/metrics/load-history";
import { LOAD_PERIOD_SECONDS } from "@/entities/metrics/metrics-series";
import { LoadFigures } from "@/features/instance-load/components/load-figures";
import { OperationTable } from "@/features/instance-load/components/operation-table";

const PERIOD_SECONDS = LOAD_PERIOD_SECONDS.toString();
const HISTORY_MINUTES = (HISTORY_SECONDS / 60).toString();

/**
 * The figures of the instance over the period, the charts over the history, then the operations over the period: the
 * table of a large app is long and would push the charts off the screen. The table shows the names as text until the
 * manifest of the instance loads, then links them to their pages.
 */
export function InstanceLoadView({
  load,
  history,
  hash,
}: {
  load: InstanceLoad;
  history: readonly LoadPoint[];
  hash: string | null;
}) {
  const unlinkedTable = <OperationTable operations={load.operations} manifest={null} />;
  return (
    <>
      <HeadedSection title={`Last ${PERIOD_SECONDS} seconds`}>
        <LoadFigures load={load} />
      </HeadedSection>
      <HeadedSection title={`Last ${HISTORY_MINUTES} minutes`}>
        <LoadCharts history={history} />
      </HeadedSection>
      <HeadedSection title={`Operations, last ${PERIOD_SECONDS} seconds`}>
        {hash === null ? (
          unlinkedTable
        ) : (
          <Suspense fallback={unlinkedTable}>
            <LinkedOperationTable operations={load.operations} hash={hash} />
          </Suspense>
        )}
      </HeadedSection>
    </>
  );
}

/** Suspends until the manifest loads. A manifest the server does not have leaves the names as text. */
function LinkedOperationTable({ operations, hash }: { operations: readonly OperationLoad[]; hash: string }) {
  const result = useManifest(hash);
  return <OperationTable operations={operations} manifest={result.kind === "loaded" ? result.manifest : null} />;
}
