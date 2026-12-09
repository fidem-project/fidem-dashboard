import { describe, expect, it } from "vitest";

import { appendSnapshot, type MetricsSeries, replaceWithWindow } from "@/entities/metrics/metrics-series";
import type { Metrics } from "@/protocol.gen";
import { buildMetrics, buildOperation, snapshotOf } from "@/testing/build-metrics";

const INSTANCE = "web-1:41";

function snapshot(metrics: Metrics) {
  return snapshotOf(INSTANCE, metrics);
}

function seriesOf(...metrics: Metrics[]): MetricsSeries {
  return metrics.map(snapshot).reduce(appendSnapshot, []);
}

function uptimes(series: MetricsSeries): number[] {
  return series.map((point) => point.uptime);
}

describe("appendSnapshot", () => {
  it("merges a partial snapshot into the previous state", () => {
    const series = seriesOf(
      buildMetrics(10, {
        full: true,
        operations: [buildOperation("transfer", { started: 5 }), buildOperation("deposit", { started: 2 })],
      }),
      buildMetrics(11, { operations: [buildOperation("transfer", { started: 7 })], cpu_seconds: 3 }),
    );

    const last = series.at(-1);
    expect(last?.operations.get("command_handler transfer")?.started).toBe(7);
    expect(last?.operations.get("command_handler deposit")?.started).toBe(2);
    expect(last?.cpuSeconds).toBe(3);
    expect(last?.durationBuckets).toHaveLength(17);
  });

  it("keeps a command apart from an event handler of the same name", () => {
    const series = seriesOf(
      buildMetrics(10, {
        full: true,
        operations: [
          buildOperation("paid.notify", { started: 1 }),
          buildOperation("paid.notify", { kind: "event_handler", started: 4 }),
        ],
      }),
    );

    expect(series.at(-1)?.operations.size).toBe(2);
  });

  it("drops a snapshot not newer than the last one", () => {
    const series = seriesOf(buildMetrics(10, { full: true }), buildMetrics(11));

    expect(appendSnapshot(series, snapshot(buildMetrics(11)))).toBe(series);
    expect(appendSnapshot(series, snapshot(buildMetrics(10.5)))).toBe(series);
  });

  it("drops a partial snapshot with nothing to merge into", () => {
    expect(appendSnapshot([], snapshot(buildMetrics(10)))).toEqual([]);
  });

  it("continues the series with a full snapshot of a new connection of the same agent", () => {
    expect(uptimes(seriesOf(buildMetrics(10, { full: true }), buildMetrics(20, { full: true })))).toEqual([10, 20]);
  });

  it("starts afresh with a full snapshot of a restarted agent", () => {
    const series = seriesOf(buildMetrics(500, { full: true }), buildMetrics(501), buildMetrics(3, { full: true }));

    expect(uptimes(series)).toEqual([3]);
  });

  it("keeps 15 minutes of uptime", () => {
    const series = seriesOf(buildMetrics(0, { full: true }), buildMetrics(100), buildMetrics(1000));

    expect(uptimes(series)).toEqual([100, 1000]);
  });
});

describe("replaceWithWindow", () => {
  it("prefers the window to a notification of the same snapshot", () => {
    // The current state after `subscribe` holds the longest lag of the whole connection.
    const currentState = snapshot(buildMetrics(12, { full: true, loop_lag_max: 2 }));
    const series = appendSnapshot([], currentState);

    const window = [snapshot(buildMetrics(11, { full: true })), snapshot(buildMetrics(12, { loop_lag_max: 0.01 }))];

    const replaced = replaceWithWindow(series, window, [currentState]);
    expect(uptimes(replaced)).toEqual([11, 12]);
    expect(replaced.at(-1)?.loopLagMax).toBe(0.01);
  });

  it("drops the notifications the window already holds, even an older full one", () => {
    const window = [snapshot(buildMetrics(11, { full: true })), snapshot(buildMetrics(13))];
    const notifications = [snapshot(buildMetrics(12, { full: true })), snapshot(buildMetrics(14))];

    expect(uptimes(replaceWithWindow([], window, notifications))).toEqual([11, 13, 14]);
  });

  it("replaces the local series", () => {
    const series = seriesOf(buildMetrics(500, { full: true }), buildMetrics(501));

    expect(uptimes(replaceWithWindow(series, [snapshot(buildMetrics(3, { full: true }))], []))).toEqual([3]);
  });

  it("keeps the local series when the window is empty", () => {
    const series = seriesOf(buildMetrics(10, { full: true }), buildMetrics(11));

    expect(replaceWithWindow(series, [], [snapshot(buildMetrics(11))])).toBe(series);
  });
});
