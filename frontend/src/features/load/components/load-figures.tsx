import type { ReactNode } from "react";

import {
  formatCount,
  formatCpu,
  formatLag,
  formatMemory,
  formatPercentile,
  formatRate,
} from "@/entities/metrics/format-load";
import type { InstanceLoad } from "@/entities/metrics/instance-load";

/**
 * The load of the whole instance or role over the period, one figure per term. The load of a role leads with the number of its
 * instances.
 */
export function LoadFigures({ load, instanceCount }: { load: InstanceLoad; instanceCount?: number }) {
  return (
    <dl className="grid grid-cols-[repeat(auto-fill,minmax(min(10rem,100%),1fr))] gap-3">
      {instanceCount !== undefined && <Figure term="Instances">{formatCount(instanceCount)}</Figure>}
      <Figure term="Operations/s">{formatRate(load.operationsPerSecond)}</Figure>
      <Figure term="Errors/s">{formatRate(load.errorsPerSecond)}</Figure>
      <Figure term="In flight">{formatCount(load.inFlight)}</Figure>
      <Figure term="Deliveries in flight">{formatCount(load.deliveriesInFlight)}</Figure>
      <Figure term="p50">{formatPercentile(load.p50)}</Figure>
      <Figure term="p95">{formatPercentile(load.p95)}</Figure>
      <Figure term="Event loop lag">{formatLag(load.loopLagSeconds)}</Figure>
      <Figure term="CPU">{formatCpu(load.cpuPercent)}</Figure>
      <Figure term="Memory">{formatMemory(load.memoryBytes)}</Figure>
    </dl>
  );
}

function Figure({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 rounded-lg border px-4 py-3">
      <dt className="text-muted-foreground text-sm">{term}</dt>
      <dd className="text-xl font-semibold tabular-nums">{children}</dd>
    </div>
  );
}
