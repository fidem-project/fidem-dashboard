import {
  byFrequency,
  durationsLoad,
  type Histogram,
  type InstanceLoad,
  instanceLoad,
  type InstanceTotals,
  type OperationLoad,
  type OperationsLoad,
  type TimedLoad,
} from "@/entities/metrics/instance-load";
import { HISTORY_SECONDS, type WatchedMetrics } from "@/entities/metrics/load-history";
import { operationKey } from "@/entities/metrics/metrics-series";

/** An instance of the role as the tab knows it: a live one is in the registry, a gone one only keeps its history. */
export interface InstanceTrack {
  readonly metrics: WatchedMetrics;
  readonly isLive: boolean;
}

/** The instances of the role by ID. */
export type RoleTracks = ReadonlyMap<string, InstanceTrack>;

/** The load of the role: the sums over its instances. */
export interface RoleLoad {
  /** The live instances over their last 10 seconds, `null` until one of them sends a snapshot. */
  readonly load: InstanceLoad | null;
  /** The live instances that sent a snapshot. */
  readonly instanceCount: number;
  /** The live and the gone instances at each second of their histories, from the oldest. */
  readonly history: readonly TimedLoad[];
}

/**
 * The tracks with the metrics of the live instances. An instance gone from the registry keeps its last metrics until its
 * last point falls out of the history of the role.
 */
export function updateTracks(tracks: RoleTracks, live: ReadonlyMap<string, WatchedMetrics>): RoleTracks {
  // A live instance replaces its previous track, so the ones that remain from before are gone.
  const all = new Map<string, InstanceTrack>([
    ...[...tracks].map(([id, { metrics }]): [string, InstanceTrack] => [id, { metrics, isLive: false }]),
    ...[...live].map(([id, metrics]): [string, InstanceTrack] => [id, { metrics, isLive: true }]),
  ]);
  // Without any history every gone instance goes, and so does a gone one without points.
  const historyStart = (lastTime([...all.values()]) ?? Infinity) - HISTORY_SECONDS;
  return new Map(
    [...all].filter(([, { metrics, isLive }]) => isLive || (metrics.history.at(-1)?.time ?? -Infinity) >= historyStart),
  );
}

export function roleLoad(tracks: RoleTracks): RoleLoad {
  const loads = [...tracks.values()]
    .filter(({ isLive }) => isLive)
    .map(({ metrics }) => instanceLoad(metrics.series))
    .filter((load) => load !== null);
  return {
    load: loads.length === 0 ? null : sumLoads(loads),
    instanceCount: loads.length,
    history: roleHistory([...tracks.values()]),
  };
}

/**
 * The sums at the whole seconds of the times of receipt: the agents send their snapshots each at its own moment. At each
 * second an instance gives its last point received by then: a live one up to the end, a gone one up to the second of
 * its last snapshot. The last second is the first one after every last point, so the last point equals the figures.
 */
function roleHistory(tracks: readonly InstanceTrack[]): readonly TimedLoad[] {
  const end = lastTime(tracks);
  if (end === undefined) {
    return [];
  }
  const lastSecond = Math.ceil(end);
  // A second before the first point of every instance has no loads and gets no point.
  const firstSecond = lastSecond - HISTORY_SECONDS;
  const loadsAt = tracks.map(walker);
  const history: TimedLoad[] = [];
  for (let second = firstSecond; second <= lastSecond; second++) {
    const loads = loadsAt.map((loadAt) => loadAt(second)).filter((load) => load !== undefined);
    // Nobody ran the role at this second: no point, rather than a point of zeros.
    if (loads.length > 0) {
      history.push({ time: second, load: sumTotals(loads) });
    }
  }
  return history;
}

/**
 * The load of the instance at each second, asked from the oldest: it moves along the history instead of searching it
 * for each second.
 */
function walker({ metrics: { history }, isLive }: InstanceTrack): (second: number) => InstanceTotals | undefined {
  const lastPoint = history.at(-1);
  const lastSecond = isLive || lastPoint === undefined ? Infinity : Math.ceil(lastPoint.time);
  let index = -1;
  return (second) => {
    while ((history[index + 1]?.time ?? Infinity) <= second) {
      index++;
    }
    return second > lastSecond ? undefined : history[index]?.load;
  };
}

/** The time of the newest point of the histories, `undefined` without points. */
function lastTime(tracks: readonly InstanceTrack[]): number | undefined {
  const lastPoints = tracks.flatMap(({ metrics }) => metrics.history.slice(-1));
  return lastPoints.length === 0 ? undefined : Math.max(...lastPoints.map(({ time }) => time));
}

function sumLoads(loads: readonly InstanceLoad[]): InstanceLoad {
  const byKey = new Map<string, OperationLoad[]>();
  for (const operation of loads.flatMap(({ operations }) => operations)) {
    const key = operationKey(operation);
    const group = byKey.get(key);
    if (group === undefined) {
      byKey.set(key, [operation]);
    } else {
      group.push(operation);
    }
  }
  return { ...sumTotals(loads), operations: [...byKey.values()].map(sumOperation).sort(byFrequency) };
}

function sumOperation(operations: readonly OperationLoad[]): OperationLoad {
  const [first] = operations;
  if (first === undefined) {
    throw new Error("No operations to add up");
  }
  return { kind: first.kind, name: first.name, ...sumOperationsLoad(operations) };
}

/**
 * The rates add up per instance, so an instance that comes or goes adds or takes its share without a jump. The lag is
 * the longest one: an average would hide a stuck instance.
 */
function sumTotals(loads: readonly InstanceTotals[]): InstanceTotals {
  return {
    ...sumOperationsLoad(loads),
    deliveriesInFlight: sum(loads.map(({ deliveriesInFlight }) => deliveriesInFlight)),
    loopLagSeconds: Math.max(...loads.map(({ loopLagSeconds }) => loopLagSeconds)),
    cpuPercent: sumKnown(loads.map(({ cpuPercent }) => cpuPercent)),
    memoryBytes: sumKnown(loads.map(({ memoryBytes }) => memoryBytes)),
  };
}

/** The percentiles come from the durations of all the instances added up, not from their own percentiles. */
function sumOperationsLoad(loads: readonly OperationsLoad[]): OperationsLoad {
  return {
    operationsPerSecond: sumKnown(loads.map(({ operationsPerSecond }) => operationsPerSecond)),
    errorsPerSecond: sumKnown(loads.map(({ errorsPerSecond }) => errorsPerSecond)),
    inFlight: sum(loads.map(({ inFlight }) => inFlight)),
    ...durationsLoad(sumHistograms(loads.map(({ durations }) => durations))),
  };
}

/** The buckets of fidem are fixed, so the counts add up by the index of the bucket. */
function sumHistograms(histograms: readonly Histogram[]): Histogram {
  const [first] = histograms;
  if (first === undefined) {
    throw new Error("No histograms to add up");
  }
  // One array for the sum: the history of a role adds up the histograms of its instances at each of 900 seconds.
  const counts = first.counts.map(() => 0);
  for (const histogram of histograms) {
    for (const [index, count] of histogram.counts.entries()) {
      counts[index] = (counts[index] ?? 0) + count;
    }
  }
  return { bounds: first.bounds, counts };
}

/** An instance with nothing to count a value from adds nothing to it; `null` when none of them has one. */
function sumKnown(values: readonly (number | null)[]): number | null {
  const known = values.filter((value) => value !== null);
  return known.length === 0 ? null : sum(known);
}

function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0);
}
