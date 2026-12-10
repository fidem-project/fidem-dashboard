import { type LoadPoint, loadPoint } from "@/entities/metrics/instance-load";
import { appendSnapshot, type MetricsSeries } from "@/entities/metrics/metrics-series";
import type { InstanceMetrics } from "@/protocol.gen";

/** How far back the history goes in `uptime`: the window of the server. */
export const HISTORY_SECONDS = 15 * 60;

/** What the frontend keeps of a watched instance. */
export interface WatchedMetrics {
  /** The full states over the period of the figures: the figures and the table. */
  readonly series: MetricsSeries;
  /** The load at each snapshot from the oldest, over `HISTORY_SECONDS`: the charts. Empty without the window. */
  readonly history: readonly LoadPoint[];
}

export const NO_METRICS: WatchedMetrics = { series: [], history: [] };

/** The series with the snapshot, and the history with the load at it. A repeat returns the same object. */
export function appendWithHistory(metrics: WatchedMetrics, snapshot: InstanceMetrics): WatchedMetrics {
  const appended = appendWithoutHistory(metrics, snapshot);
  return appended === metrics ? metrics : { ...appended, history: appendLoadPoint(metrics.history, appended.series) };
}

/**
 * The series with the snapshot, without the history: a page with the figures of a hundred instances would compute a
 * point for each of their snapshots for nothing. A repeat returns the same object.
 */
export function appendWithoutHistory(metrics: WatchedMetrics, snapshot: InstanceMetrics): WatchedMetrics {
  const series = appendSnapshot(metrics.series, snapshot);
  return series === metrics.series ? metrics : { ...metrics, series };
}

/**
 * The series and the history of the window, then of the notifications that came while the window was requested: their
 * snapshots are newer than the window only if the server got them after it answered.
 *
 * An empty window keeps the metrics, which already hold those notifications: the instance is gone or has sent nothing,
 * and the data already shown stays. Only a page with the window requests it, so the metrics always get the history.
 */
export function replaceWithWindow(
  metrics: WatchedMetrics,
  window: readonly InstanceMetrics[],
  notifications: readonly InstanceMetrics[],
): WatchedMetrics {
  const fromWindow = window.reduce(appendWithHistory, NO_METRICS);
  const lastWindowPoint = fromWindow.series.at(-1);
  if (lastWindowPoint === undefined) {
    return metrics;
  }
  return notifications
    .filter((notification) => notification.metrics.uptime > lastWindowPoint.uptime)
    .reduce(appendWithHistory, fromWindow);
}

/**
 * The history with the load at the last point of the series. The series starts afresh with a restarted agent, so a
 * point not newer than the last one starts the history afresh too.
 */
function appendLoadPoint(history: readonly LoadPoint[], series: MetricsSeries): readonly LoadPoint[] {
  const point = loadPoint(series);
  const last = history.at(-1);
  if (last !== undefined && point.uptime <= last.uptime) {
    return [point];
  }
  return [...history.filter(({ uptime }) => uptime >= point.uptime - HISTORY_SECONDS), point];
}
