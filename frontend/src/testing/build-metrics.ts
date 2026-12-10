import { appendWithHistory, NO_METRICS, type WatchedMetrics } from "@/entities/metrics/load-history";
import type { InstanceMetrics, Metrics, OperationMetrics } from "@/protocol.gen";

/** The bounds of fidem: from 1 ms doubling up to 32.768 s, then 60 s. */
export const DURATION_BUCKETS: readonly number[] = [
  ...Array.from({ length: 16 }, (_, power) => 0.001 * 2 ** power),
  60,
];

/** The durations with the counts at the indexes of their buckets: the last index is the bucket `+Inf`. */
export function durations(countsByBucket: Readonly<Record<number, number>> = {}): number[] {
  return Array.from({ length: DURATION_BUCKETS.length + 1 }, (_, index) => countsByBucket[index] ?? 0);
}

/** A command by default, with no operations at all. */
export function buildOperation(name: string, fields: Partial<OperationMetrics> = {}): OperationMetrics {
  return {
    name,
    kind: "command_handler",
    started: 0,
    succeeded: 0,
    failed: 0,
    cancelled: 0,
    durations: durations(),
    ...fields,
  };
}

/** A partial snapshot by default; a full one carries the buckets. 100 MiB of memory, no lag, no CPU. */
export function buildMetrics(uptime: number, fields: Partial<Omit<Metrics, "uptime">> = {}): Metrics {
  const full = fields.full ?? false;
  return {
    uptime,
    full,
    ...(full ? { duration_buckets: [...DURATION_BUCKETS] } : {}),
    operations: [],
    loop_lag_max: 0,
    cpu_seconds: 0,
    memory_bytes: 100 * 2 ** 20,
    ...fields,
  };
}

/** The notification of the instance, received at a fixed time. */
export function snapshotOf(instance: string, metrics: Metrics): InstanceMetrics {
  return { instance, received_at: "2026-12-09T10:00:00+00:00", metrics };
}

/** The notification of the instance, received at its `uptime` in seconds since the epoch: the time shows the uptime. */
export function snapshotAtUptime(instance: string, metrics: Metrics): InstanceMetrics {
  return { instance, received_at: new Date(metrics.uptime * 1000).toISOString(), metrics };
}

/** The metrics a page with the window keeps of the snapshots, each received at its `uptime`. */
export function buildWatchedMetrics(instance: string, ...metrics: Metrics[]): WatchedMetrics {
  return metrics.map((item) => snapshotAtUptime(instance, item)).reduce(appendWithHistory, NO_METRICS);
}
