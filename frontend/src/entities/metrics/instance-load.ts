import {
  type MetricsPoint,
  type MetricsSeries,
  operationKey,
  periodStartIndex,
} from "@/entities/metrics/metrics-series";
import type { OperationMetrics } from "@/protocol.gen";

/**
 * A percentile known up to the bounds of the buckets: at most the bound of its bucket, or above the last bound when it
 * falls into the bucket `+Inf`.
 */
export interface Percentile {
  readonly kind: "at-most" | "above";
  readonly seconds: number;
}

/** The finished operations by the buckets of their durations. */
export interface Histogram {
  /** The upper bounds of the buckets in seconds; the last bucket, `+Inf`, is above the last bound. */
  readonly bounds: readonly number[];
  readonly counts: readonly number[];
}

/** The load of some operations. A rate or a percentile is `null` when there is nothing to count it from. */
export interface OperationsLoad {
  /** The finished operations per second: succeeded, failed and cancelled. */
  readonly operationsPerSecond: number | null;
  readonly errorsPerSecond: number | null;
  /** Started and not yet finished at the last snapshot. */
  readonly inFlight: number;
  /** The percentiles of several instances add up their durations first. */
  readonly durations: Histogram;
  readonly p50: Percentile | null;
  readonly p95: Percentile | null;
}

export interface OperationLoad extends OperationsLoad {
  readonly kind: OperationMetrics["kind"];
  readonly name: string;
}

/** The load of the whole instance, or of a role over its instances: the figures of the page. */
export interface InstanceTotals extends OperationsLoad {
  /** The outbox deliveries in flight: the event handlers in flight. */
  readonly deliveriesInFlight: number;
  readonly loopLagSeconds: number;
  /** Above 100 with several threads. */
  readonly cpuPercent: number | null;
  readonly memoryBytes: number | null;
}

/** The load of the whole instance or role and of each operation: the figures and the table. */
export interface InstanceLoad extends InstanceTotals {
  /** From the most frequent one, then by name. */
  readonly operations: readonly OperationLoad[];
}

/** The load of an instance or of a role at a moment: a point of the charts. */
export interface TimedLoad {
  /** When the server received the snapshot of the point, in seconds since the epoch. */
  readonly time: number;
  readonly load: InstanceTotals;
}

/** The load of the instance at a snapshot: a point of the history. */
export interface LoadPoint extends TimedLoad {
  /** The history keeps its last minutes by the `uptime` of the snapshots. */
  readonly uptime: number;
}

/** The counters an operation adds up over a period: the whole life of the agent at one point, or a difference. */
interface Counts {
  readonly finished: number;
  readonly failed: number;
  readonly inFlight: number;
  readonly durations: readonly number[];
}

/** The `LOAD_PERIOD_SECONDS` of the series that end at its last point. */
interface Period {
  readonly start: MetricsPoint;
  readonly end: MetricsPoint;
  /** `null` for a single point: the rates, the percentiles and the CPU need the difference of two. */
  readonly seconds: number | null;
  /** The longest delay of the event loop over the period. */
  readonly loopLagSeconds: number;
  readonly operations: readonly (Pick<OperationLoad, "kind" | "name"> & { readonly counts: Counts })[];
  /** The counts of all the operations together. */
  readonly total: Counts;
}

/** The load at the last point of the series, `null` for an empty series. */
export function instanceLoad(series: MetricsSeries): InstanceLoad | null {
  if (series.length === 0) {
    return null;
  }
  const period = lastPeriod(series);
  return {
    ...totalsOf(period),
    operations: period.operations
      .map(({ kind, name, counts }) => ({ kind, name, ...load(counts, period) }))
      .sort(byFrequency),
  };
}

/** The load of the whole instance at the last point of the series, `null` for an empty series: the figures alone. */
export function instanceTotals(series: MetricsSeries): InstanceTotals | null {
  return series.length === 0 ? null : totalsOf(lastPeriod(series));
}

/**
 * The load of the whole instance at the last point of a non-empty series: the history adds one with each snapshot.
 * Only the table needs the load of each operation, so the point leaves it out.
 */
export function loadPoint(series: MetricsSeries): LoadPoint {
  const period = lastPeriod(series);
  return {
    time: Date.parse(period.end.receivedAt) / 1000,
    uptime: period.end.uptime,
    load: totalsOf(period),
  };
}

/** The `LOAD_PERIOD_SECONDS` of the series that end at its last point. */
function lastPeriod(series: MetricsSeries): Period {
  const end = series.at(-1);
  if (end === undefined) {
    throw new Error("An empty series has no period");
  }
  const startIndex = periodStartIndex(series, end.uptime);
  const start = series[startIndex] ?? end;
  const seconds = start === end ? null : end.uptime - start.uptime;
  // A point holds the longest delay since the previous one, so the first point of a period is not part of it.
  const lagPoints = series.slice(seconds === null ? startIndex : startIndex + 1);
  const operations = [...end.operations.values()].map((operation) => ({
    kind: operation.kind,
    name: operation.name,
    counts: periodCounts(operation, start),
  }));
  return {
    start,
    end,
    seconds,
    loopLagSeconds: Math.max(...lagPoints.map((point) => point.loopLagMax)),
    operations,
    total: sumCounts(operations.map(({ counts }) => counts)),
  };
}

function totalsOf(period: Period): InstanceTotals {
  const { start, end, seconds, operations, total } = period;
  const eventHandlers = operations.filter(({ kind }) => kind === "event_handler");
  return {
    ...load(total, period),
    deliveriesInFlight: eventHandlers.reduce((sum, { counts }) => sum + counts.inFlight, 0),
    loopLagSeconds: period.loopLagSeconds,
    cpuPercent: seconds === null ? null : ((end.cpuSeconds - start.cpuSeconds) / seconds) * 100,
    memoryBytes: end.memoryBytes,
  };
}

/**
 * The counts from the start to the end for the rates; in flight is what the end shows. A single point is its own
 * start, so it counts nothing.
 */
function periodCounts(operation: OperationMetrics, start: MetricsPoint): Counts {
  const atEnd = countsOf(operation);
  // An operation absent from the start had not started yet.
  const before = start.operations.get(operationKey(operation));
  if (before === undefined) {
    return atEnd;
  }
  const atStart = countsOf(before);
  return {
    finished: atEnd.finished - atStart.finished,
    failed: atEnd.failed - atStart.failed,
    inFlight: atEnd.inFlight,
    durations: atEnd.durations.map((count, index) => count - (atStart.durations[index] ?? 0)),
  };
}

function countsOf({ started, succeeded, failed, cancelled, durations }: OperationMetrics): Counts {
  const finished = succeeded + failed + cancelled;
  return { finished, failed, inFlight: started - finished, durations };
}

function sumCounts(counts: readonly Counts[]): Counts {
  return counts.reduce(
    (sum, item) => ({
      finished: sum.finished + item.finished,
      failed: sum.failed + item.failed,
      inFlight: sum.inFlight + item.inFlight,
      durations: item.durations.map((count, index) => count + (sum.durations[index] ?? 0)),
    }),
    { finished: 0, failed: 0, inFlight: 0, durations: [] },
  );
}

function load(counts: Counts, { seconds, end }: Period): OperationsLoad {
  return {
    operationsPerSecond: seconds === null ? null : counts.finished / seconds,
    errorsPerSecond: seconds === null ? null : counts.failed / seconds,
    inFlight: counts.inFlight,
    ...durationsLoad({ bounds: end.durationBuckets, counts: counts.durations }),
  };
}

/** The durations with the percentiles of the load: the load of a role counts them from its durations added up. */
export function durationsLoad(durations: Histogram): Pick<OperationsLoad, "durations" | "p50" | "p95"> {
  return { durations, p50: percentile(durations, 0.5), p95: percentile(durations, 0.95) };
}

/** The bucket where the rank of the quantile falls among the finished operations; `null` when none finished. */
function percentile({ bounds, counts }: Histogram, quantile: number): Percentile | null {
  const total = counts.reduce((sum, count) => sum + count, 0);
  if (total === 0) {
    return null;
  }
  const rank = Math.ceil(quantile * total);
  let cumulative = 0;
  for (const [index, count] of counts.entries()) {
    cumulative += count;
    const bound = bounds[index];
    if (cumulative >= rank && bound !== undefined) {
      return { kind: "at-most", seconds: bound };
    }
  }
  const lastBound = bounds.at(-1);
  if (lastBound === undefined) {
    throw new Error("A snapshot has no duration buckets");
  }
  return { kind: "above", seconds: lastBound };
}

/** The busiest first; equal ones by name, so the rows do not jump every second. */
export function byFrequency(a: OperationLoad, b: OperationLoad): number {
  return (b.operationsPerSecond ?? 0) - (a.operationsPerSecond ?? 0) || a.name.localeCompare(b.name);
}
