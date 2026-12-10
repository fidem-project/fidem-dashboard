import { describe, expect, it } from "vitest";

import { instanceLoad } from "@/entities/metrics/instance-load";
import { appendSnapshot, type MetricsSeries } from "@/entities/metrics/metrics-series";
import type { Metrics } from "@/protocol.gen";
import { buildMetrics, buildOperation, durations, snapshotAtUptime } from "@/testing/build-metrics";

/** The series of the snapshots, each received at its `uptime` in seconds since the epoch. */
function seriesOf(...metrics: Metrics[]): MetricsSeries {
  return metrics.map((item) => snapshotAtUptime("web-1:41", item)).reduce<MetricsSeries>(appendSnapshot, []);
}

function loadOf(...metrics: Metrics[]) {
  const load = instanceLoad(seriesOf(...metrics));
  if (load === null) {
    throw new Error("No load from a non-empty series");
  }
  return load;
}

describe("instanceLoad", () => {
  it("has no load without snapshots", () => {
    expect(instanceLoad([])).toBeNull();
  });

  it("counts the finished operations and the errors per second over the last 10 seconds", () => {
    const load = loadOf(
      buildMetrics(100, { full: true, operations: [buildOperation("transfer", { started: 10, succeeded: 10 })] }),
      buildMetrics(102, { operations: [buildOperation("transfer", { started: 30, succeeded: 26, failed: 2 })] }),
      buildMetrics(112, {
        operations: [buildOperation("transfer", { started: 63, succeeded: 50, failed: 7, cancelled: 2 })],
      }),
    );

    // From 102 to 112: 31 finished, 5 failed, and 4 still in flight.
    expect(load.operationsPerSecond).toBeCloseTo(3.1);
    expect(load.errorsPerSecond).toBeCloseTo(0.5);
    expect(load.inFlight).toBe(4);
  });

  it("counts over the whole series when it is shorter than 10 seconds", () => {
    const load = loadOf(
      buildMetrics(100, { full: true, operations: [buildOperation("transfer", { started: 1, succeeded: 1 })] }),
      buildMetrics(104, { operations: [buildOperation("transfer", { started: 9, succeeded: 9 })] }),
    );

    expect(load.operationsPerSecond).toBe(2);
  });

  it("counts an operation that started within the period from zero", () => {
    const load = loadOf(
      buildMetrics(100, { full: true }),
      buildMetrics(110, { operations: [buildOperation("transfer", { started: 5, succeeded: 5 })] }),
    );

    expect(load.operationsPerSecond).toBe(0.5);
  });

  it("knows only what a single snapshot shows", () => {
    const load = loadOf(
      buildMetrics(100, {
        full: true,
        operations: [
          buildOperation("transfer", { started: 5, succeeded: 3, durations: durations({ 2: 3 }) }),
          buildOperation("paid.notify", { kind: "event_handler", started: 2 }),
        ],
        loop_lag_max: 0.02,
        memory_bytes: 2 ** 20,
      }),
    );

    expect(load).toMatchObject({
      operationsPerSecond: null,
      errorsPerSecond: null,
      p50: null,
      cpuPercent: null,
      inFlight: 4,
      deliveriesInFlight: 2,
      loopLagSeconds: 0.02,
      memoryBytes: 2 ** 20,
    });
  });

  it("finds the percentiles in the difference of the histograms", () => {
    const load = loadOf(
      buildMetrics(100, { full: true, operations: [buildOperation("transfer", { durations: durations({ 9: 50 }) })] }),
      buildMetrics(110, {
        // 90 within 4 ms and 10 within 64 ms since the start; the 50 slow ones before it do not count.
        operations: [buildOperation("transfer", { durations: durations({ 2: 90, 6: 10, 9: 50 }) })],
      }),
    );

    expect(load.p50).toEqual({ kind: "at-most", seconds: 0.004 });
    expect(load.p95).toEqual({ kind: "at-most", seconds: 0.064 });
  });

  it("puts a percentile in the bucket +Inf above the last bound", () => {
    const load = loadOf(
      buildMetrics(100, { full: true }),
      buildMetrics(110, { operations: [buildOperation("transfer", { durations: durations({ 17: 1 }) })] }),
    );

    expect(load.p50).toEqual({ kind: "above", seconds: 60 });
  });

  it("has no percentiles without finished operations in the period", () => {
    const load = loadOf(
      buildMetrics(100, { full: true, operations: [buildOperation("transfer", { durations: durations({ 2: 5 }) })] }),
      buildMetrics(110, { operations: [buildOperation("transfer", { started: 1, durations: durations({ 2: 5 }) })] }),
    );

    expect(load.p95).toBeNull();
  });

  it("takes the longest lag of the period, past its first snapshot", () => {
    const load = loadOf(
      buildMetrics(100, { full: true, loop_lag_max: 5 }),
      buildMetrics(105, { loop_lag_max: 0.3 }),
      buildMetrics(110, { loop_lag_max: 0.1 }),
    );

    expect(load.loopLagSeconds).toBe(0.3);
  });

  it("counts CPU over 100 % for several threads", () => {
    const load = loadOf(buildMetrics(100, { full: true, cpu_seconds: 1 }), buildMetrics(110, { cpu_seconds: 16 }));

    expect(load.cpuPercent).toBe(150);
  });

  it("orders the operations from the most frequent, then by name", () => {
    const load = loadOf(
      buildMetrics(100, {
        full: true,
        operations: [buildOperation("withdraw"), buildOperation("idle"), buildOperation("deposit")],
      }),
      buildMetrics(110, {
        operations: [
          buildOperation("withdraw", { started: 10, succeeded: 10 }),
          buildOperation("deposit", { started: 30, succeeded: 30 }),
        ],
      }),
    );

    expect(load.operations.map(({ name }) => name)).toEqual(["deposit", "withdraw", "idle"]);
  });
});
