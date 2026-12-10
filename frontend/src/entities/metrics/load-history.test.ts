import { describe, expect, it } from "vitest";

import { instanceLoad } from "@/entities/metrics/instance-load";
import {
  appendWithHistory,
  appendWithoutHistory,
  NO_METRICS,
  replaceWithWindow,
  type WatchedMetrics,
} from "@/entities/metrics/load-history";
import type { InstanceMetrics, Metrics } from "@/protocol.gen";
import {
  buildMetrics,
  buildOperation,
  buildWatchedMetrics,
  durations,
  snapshotAtUptime,
} from "@/testing/build-metrics";

function snapshot(metrics: Metrics): InstanceMetrics {
  return snapshotAtUptime("web-1:41", metrics);
}

function withHistory(...metrics: Metrics[]): WatchedMetrics {
  return buildWatchedMetrics("web-1:41", ...metrics);
}

function uptimes({ history }: WatchedMetrics): number[] {
  return history.map(({ uptime }) => uptime);
}

describe("appendWithHistory", () => {
  it("adds the load at each snapshot over the 10 seconds before it, at the time it was received", () => {
    const { history } = withHistory(
      buildMetrics(100, { full: true, operations: [buildOperation("transfer")] }),
      buildMetrics(105, { operations: [buildOperation("transfer", { started: 10, succeeded: 10 })] }),
      buildMetrics(110, { operations: [buildOperation("transfer", { started: 20, succeeded: 20 })] }),
      buildMetrics(120, { operations: [buildOperation("transfer", { started: 60, succeeded: 60 })] }),
    );

    expect(history.map(({ time }) => time)).toEqual([100, 105, 110, 120]);
    // The first point has nothing to count from; then from 100, from 100 again and from 110.
    expect(history.map(({ load }) => load.operationsPerSecond)).toEqual([null, 2, 2, 4]);
  });

  it("gives each point the durations of all the operations over its period", () => {
    const { history } = withHistory(
      buildMetrics(100, {
        full: true,
        operations: [
          buildOperation("transfer", { started: 1, succeeded: 1, durations: durations({ 0: 1 }) }),
          buildOperation("deposit"),
        ],
      }),
      buildMetrics(110, {
        operations: [
          buildOperation("transfer", { started: 4, succeeded: 4, durations: durations({ 0: 2, 3: 2 }) }),
          buildOperation("deposit", { started: 2, succeeded: 1, failed: 1, durations: durations({ 3: 1, 17: 1 }) }),
        ],
      }),
    );

    const last = history.at(-1)?.load.durations;
    expect(last?.bounds).toHaveLength(17);
    expect(last?.counts).toEqual(durations({ 0: 1, 3: 3, 17: 1 }));
  });

  it("ends with the load of the series, without the operations one by one", () => {
    const metrics = withHistory(
      buildMetrics(100, { full: true, operations: [buildOperation("transfer")], cpu_seconds: 1 }),
      buildMetrics(104, { operations: [buildOperation("transfer", { started: 9, succeeded: 8 })], cpu_seconds: 3 }),
    );

    const last = metrics.history.at(-1)?.load;
    expect(last).not.toHaveProperty("operations");
    expect(instanceLoad(metrics.series)).toMatchObject(last ?? {});
  });

  it("takes the lag of each point from its own period, not from the newer points", () => {
    const { history } = withHistory(
      buildMetrics(100, { full: true }),
      buildMetrics(105, { loop_lag_max: 0.05 }),
      buildMetrics(110),
      buildMetrics(125, { loop_lag_max: 0.01 }),
    );

    expect(history.map(({ load }) => load.loopLagSeconds)).toEqual([0, 0.05, 0.05, 0.01]);
  });

  it("counts each point of the thinned part of the window over the point before it", () => {
    const { history } = withHistory(
      buildMetrics(0, { full: true, operations: [buildOperation("transfer")] }),
      buildMetrics(10, { operations: [buildOperation("transfer", { started: 10, succeeded: 10 })] }),
      buildMetrics(20, { operations: [buildOperation("transfer", { started: 30, succeeded: 30 })] }),
    );

    expect(history.map(({ load }) => load.operationsPerSecond)).toEqual([null, 1, 2]);
  });

  it("returns the same metrics for a repeat", () => {
    const metrics = withHistory(buildMetrics(10, { full: true }), buildMetrics(11));

    expect(appendWithHistory(metrics, snapshot(buildMetrics(11)))).toBe(metrics);
  });

  it("keeps 15 minutes of uptime", () => {
    const metrics = withHistory(
      buildMetrics(0, { full: true }),
      buildMetrics(99),
      buildMetrics(100),
      buildMetrics(1000),
    );

    expect(uptimes(metrics)).toEqual([100, 1000]);
  });

  it("starts afresh with a full snapshot of a restarted agent", () => {
    const metrics = withHistory(buildMetrics(500, { full: true }), buildMetrics(501), buildMetrics(3, { full: true }));

    expect(uptimes(metrics)).toEqual([3]);
  });
});

describe("appendWithoutHistory", () => {
  it("keeps the series and no history", () => {
    const metrics = [buildMetrics(10, { full: true }), buildMetrics(11)]
      .map(snapshot)
      .reduce(appendWithoutHistory, NO_METRICS);

    expect(metrics.series.map(({ uptime }) => uptime)).toEqual([10, 11]);
    expect(metrics.history).toEqual([]);
  });

  it("returns the same metrics for a repeat", () => {
    const metrics = appendWithoutHistory(NO_METRICS, snapshot(buildMetrics(10, { full: true })));

    expect(appendWithoutHistory(metrics, snapshot(buildMetrics(10)))).toBe(metrics);
  });
});

describe("replaceWithWindow", () => {
  it("builds the history of the window", () => {
    const window = [buildMetrics(11, { full: true }), buildMetrics(12), buildMetrics(13)].map(snapshot);

    expect(uptimes(replaceWithWindow(NO_METRICS, window, []))).toEqual([11, 12, 13]);
  });

  it("prefers the window to a notification of the same snapshot", () => {
    // The current state after `subscribe` holds the longest lag of the whole connection.
    const currentState = snapshot(buildMetrics(12, { full: true, loop_lag_max: 2 }));
    const metrics = appendWithHistory(NO_METRICS, currentState);

    const window = [buildMetrics(11, { full: true }), buildMetrics(12, { loop_lag_max: 0.01 })].map(snapshot);

    const replaced = replaceWithWindow(metrics, window, [currentState]);
    expect(uptimes(replaced)).toEqual([11, 12]);
    expect(replaced.history.at(-1)?.load.loopLagSeconds).toBe(0.01);
  });

  it("drops the notifications the window already holds, even an older full one", () => {
    const window = [buildMetrics(11, { full: true }), buildMetrics(13)].map(snapshot);
    const notifications = [buildMetrics(12, { full: true }), buildMetrics(14)].map(snapshot);

    expect(uptimes(replaceWithWindow(NO_METRICS, window, notifications))).toEqual([11, 13, 14]);
  });

  it("replaces the local series and history", () => {
    const metrics = withHistory(buildMetrics(500, { full: true }), buildMetrics(501));

    const replaced = replaceWithWindow(metrics, [snapshot(buildMetrics(3, { full: true }))], []);
    expect(replaced.series.map(({ uptime }) => uptime)).toEqual([3]);
    expect(uptimes(replaced)).toEqual([3]);
  });

  it("keeps the local metrics when the window is empty", () => {
    const metrics = withHistory(buildMetrics(10, { full: true }), buildMetrics(11));

    expect(replaceWithWindow(metrics, [], [snapshot(buildMetrics(11))])).toBe(metrics);
  });
});
