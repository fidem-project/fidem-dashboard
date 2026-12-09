import type { InstanceMetrics, Metrics, OperationMetrics } from "@/protocol.gen";

/** How far back the series goes in `uptime`: the window of the server. */
export const SERIES_SECONDS = 15 * 60;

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

/** The full states from the oldest, at most 15 minutes of `uptime`. */
export type MetricsSeries = readonly MetricsPoint[];

/**
 * The key of an operation in a point: the name alone is ambiguous, a command may be named like a handler of an
 * event, `event.handler`.
 */
export function operationKey({ kind, name }: Pick<OperationMetrics, "kind" | "name">): string {
  return `${kind} ${name}`;
}

/**
 * The series with the snapshot of a notification at the end.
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
  return [...series.filter((kept) => kept.uptime >= point.uptime - SERIES_SECONDS), point];
}

/**
 * The series of the window, then the notifications that came while the window was requested: their snapshots are
 * newer than the window only if the server got them after it answered.
 *
 * An empty window keeps the series, which already holds those notifications: the instance is gone or has sent nothing,
 * and the data already shown stays.
 */
export function replaceWithWindow(
  series: MetricsSeries,
  window: readonly InstanceMetrics[],
  notifications: readonly InstanceMetrics[],
): MetricsSeries {
  const windowSeries = window.reduce(appendSnapshot, []);
  const lastWindowPoint = windowSeries.at(-1);
  if (lastWindowPoint === undefined) {
    return series;
  }
  return notifications
    .filter((notification) => notification.metrics.uptime > lastWindowPoint.uptime)
    .reduce(appendSnapshot, windowSeries);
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
