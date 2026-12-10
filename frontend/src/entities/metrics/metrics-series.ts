import type { InstanceMetrics, Metrics, OperationMetrics } from "@/protocol.gen";

/** The figures of the page average the load over this many seconds of `uptime`, and the series keeps them. */
export const LOAD_PERIOD_SECONDS = 10;

/**
 * The full state of an instance at one snapshot: the counters of every operation that started at least once.
 *
 * The agent sends only the operations that changed, so the frontend merges each snapshot into the previous state.
 */
export interface MetricsPoint {
  readonly uptime: number;
  readonly receivedAt: string;
  /** The upper bounds of the buckets of `OperationMetrics.durations` in seconds. */
  readonly durationBuckets: readonly number[];
  readonly operations: ReadonlyMap<string, OperationMetrics>;
  /** The longest delay of the event loop since the previous snapshot in seconds. */
  readonly loopLagMax: number;
  readonly cpuSeconds: number;
  readonly memoryBytes: number | null;
}

/** The full states from the oldest, over the last `LOAD_PERIOD_SECONDS` of `uptime`. */
export type MetricsSeries = readonly MetricsPoint[];

/**
 * The key of an operation in a point: the name alone is ambiguous, a command may be named like a handler of an
 * event, `event.handler`.
 */
export function operationKey({ kind, name }: Pick<OperationMetrics, "kind" | "name">): string {
  return `${kind} ${name}`;
}

/**
 * The series with the snapshot of a notification at the end, kept from where the period ending at it starts: the load
 * over the last `LOAD_PERIOD_SECONDS` needs that point.
 *
 * A full snapshot with a smaller `uptime` comes from a restarted agent with the same ID, so it starts the series
 * afresh. Any other snapshot not newer than the last point is a repeat, and so is a partial one with nothing to merge
 * into.
 */
export function appendSnapshot(series: MetricsSeries, { metrics, received_at }: InstanceMetrics): MetricsSeries {
  const last = series.at(-1);
  if (metrics.full && (last === undefined || metrics.uptime < last.uptime)) {
    return [fullPoint(metrics, received_at)];
  }
  if (last === undefined || metrics.uptime <= last.uptime) {
    return series;
  }
  const point = metrics.full ? fullPoint(metrics, received_at) : mergedPoint(last, metrics, received_at);
  // The points are full states, so the older ones go without loss: the counters are cumulative.
  return [...series.slice(periodStartIndex(series, point.uptime)), point];
}

/**
 * Where the period ending at `endUptime` starts: at the last point at least `LOAD_PERIOD_SECONDS` older than the end,
 * otherwise at the first one. Points newer than the end never start its period.
 */
export function periodStartIndex(series: MetricsSeries, endUptime: number): number {
  return Math.max(
    0,
    series.findLastIndex((point) => point.uptime <= endUptime - LOAD_PERIOD_SECONDS),
  );
}

function fullPoint(metrics: Metrics, receivedAt: string): MetricsPoint {
  const { duration_buckets: durationBuckets } = metrics;
  if (durationBuckets === undefined) {
    throw new Error("A full snapshot has no duration_buckets: the server accepts none without them");
  }
  const operations = new Map(metrics.operations.map((operation) => [operationKey(operation), operation]));
  return point(metrics, receivedAt, durationBuckets, operations);
}

/** A partial snapshot carries only the operations that changed: the others keep their counters. */
function mergedPoint(previous: MetricsPoint, metrics: Metrics, receivedAt: string): MetricsPoint {
  const operations = new Map(previous.operations);
  for (const operation of metrics.operations) {
    operations.set(operationKey(operation), operation);
  }
  return point(metrics, receivedAt, previous.durationBuckets, operations);
}

function point(
  metrics: Metrics,
  receivedAt: string,
  durationBuckets: readonly number[],
  operations: ReadonlyMap<string, OperationMetrics>,
): MetricsPoint {
  return {
    uptime: metrics.uptime,
    receivedAt,
    durationBuckets,
    operations,
    loopLagMax: metrics.loop_lag_max,
    cpuSeconds: metrics.cpu_seconds,
    memoryBytes: metrics.memory_bytes,
  };
}
