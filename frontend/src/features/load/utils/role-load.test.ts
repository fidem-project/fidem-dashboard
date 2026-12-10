import { describe, expect, it } from "vitest";

import { NO_METRICS, type WatchedMetrics } from "@/entities/metrics/load-history";
import { roleLoad, type RoleTracks, updateTracks } from "@/features/load/utils/role-load";
import type { Metrics } from "@/protocol.gen";
import { buildMetrics, buildOperation, buildWatchedMetrics, durations } from "@/testing/build-metrics";

const A = "web-1:41";
const B = "web-2:42";

/** The tracks after one recount with these live instances. */
function tracksOf(live: Record<string, WatchedMetrics>, previous: RoleTracks = new Map()): RoleTracks {
  return updateTracks(previous, new Map(Object.entries(live)));
}

function loadOf(live: Record<string, WatchedMetrics>) {
  const { load } = roleLoad(tracksOf(live));
  if (load === null) {
    throw new Error("No load from instances with snapshots");
  }
  return load;
}

/** Ten seconds of an instance: from 100 to 110, at the given phase of its snapshots. */
function busy(instance: string, fields: Partial<Omit<Metrics, "uptime">>, phase = 0): WatchedMetrics {
  return buildWatchedMetrics(
    instance,
    buildMetrics(100 + phase, { full: true, operations: [buildOperation("transfer")] }),
    buildMetrics(110 + phase, fields),
  );
}

describe("roleLoad", () => {
  it("adds up the rates, the operations in flight, the CPU and the memory of the instances", () => {
    const load = loadOf({
      [A]: busy(A, {
        operations: [buildOperation("transfer", { started: 22, succeeded: 20, failed: 1 })],
        cpu_seconds: 2,
      }),
      [B]: busy(B, { operations: [buildOperation("transfer", { started: 31, succeeded: 30 })], cpu_seconds: 3 }),
    });

    expect(load.operationsPerSecond).toBeCloseTo(5.1);
    expect(load.errorsPerSecond).toBeCloseTo(0.1);
    expect(load.inFlight).toBe(2);
    expect(load.cpuPercent).toBeCloseTo(50);
    expect(load.memoryBytes).toBe(200 * 2 ** 20);
  });

  it("counts the percentiles over the durations of the instances added up", () => {
    const load = loadOf({
      [A]: busy(A, {
        operations: [buildOperation("transfer", { started: 10, succeeded: 10, durations: durations({ 0: 10 }) })],
      }),
      [B]: busy(B, {
        operations: [buildOperation("transfer", { started: 10, succeeded: 10, durations: durations({ 5: 10 }) })],
      }),
    });

    // Half of the 20 took up to 1 ms, the slowest tenth up to 32 ms.
    expect(load.p50).toEqual({ kind: "at-most", seconds: 0.001 });
    expect(load.p95).toEqual({ kind: "at-most", seconds: 0.032 });
  });

  it("takes the longest lag of the instances", () => {
    const load = loadOf({ [A]: busy(A, { loop_lag_max: 0.2 }), [B]: busy(B, { loop_lag_max: 0.01 }) });

    expect(load.loopLagSeconds).toBe(0.2);
  });

  it("leaves an instance with one snapshot out of the rates, but counts what it has", () => {
    const { load, instanceCount } = roleLoad(
      tracksOf({
        [A]: busy(A, { operations: [buildOperation("transfer", { started: 20, succeeded: 20 })] }),
        [B]: buildWatchedMetrics(
          B,
          buildMetrics(5, { full: true, operations: [buildOperation("transfer", { started: 3 })] }),
        ),
      }),
    );

    expect(instanceCount).toBe(2);
    expect(load?.operationsPerSecond).toBe(2);
    expect(load?.inFlight).toBe(3);
    expect(load?.cpuPercent).toBe(0);
  });

  it("adds up the operations of the instances by kind and name, the most frequent first", () => {
    const load = loadOf({
      [A]: buildWatchedMetrics(
        A,
        buildMetrics(100, { full: true }),
        buildMetrics(110, {
          operations: [
            buildOperation("transfer", { started: 10, succeeded: 10 }),
            buildOperation("transfer", { kind: "event_handler", started: 30, succeeded: 30 }),
          ],
        }),
      ),
      [B]: buildWatchedMetrics(
        B,
        buildMetrics(100, { full: true }),
        buildMetrics(110, { operations: [buildOperation("transfer", { started: 30, succeeded: 30 })] }),
      ),
    });

    expect(load.operations.map(({ kind, name, operationsPerSecond }) => [kind, name, operationsPerSecond])).toEqual([
      ["command_handler", "transfer", 4],
      ["event_handler", "transfer", 3],
    ]);
  });

  it("has no load until an instance sends a snapshot", () => {
    expect(roleLoad(tracksOf({ [A]: NO_METRICS }))).toEqual({ load: null, instanceCount: 0, history: [] });
  });

  describe("history", () => {
    const inFlight = (started: number) => ({ operations: [buildOperation("transfer", { started })] });

    it("adds up the last point of each instance at each whole second", () => {
      const tracks = tracksOf({
        [A]: buildWatchedMetrics(A, buildMetrics(100, { full: true, ...inFlight(1) }), buildMetrics(101, inFlight(2))),
        // Half a second later than A, and a point that comes later still.
        [B]: buildWatchedMetrics(
          B,
          buildMetrics(100.5, { full: true, ...inFlight(10) }),
          buildMetrics(101.5, inFlight(20)),
          buildMetrics(102.5, inFlight(30)),
        ),
      });

      const { load, history } = roleLoad(tracks);
      expect(history.map(({ time, load: { inFlight } }) => [time, inFlight])).toEqual([
        [100, 1],
        [101, 12],
        [102, 22],
        [103, 32],
      ]);
      expect(load).toMatchObject(history.at(-1)?.load ?? {});
    });

    it("keeps a gone instance up to the second of its last snapshot, out of the figures", () => {
      const before = tracksOf({
        [A]: buildWatchedMetrics(A, buildMetrics(100, { full: true, ...inFlight(1) })),
        [B]: buildWatchedMetrics(B, buildMetrics(100.5, { full: true, ...inFlight(10) })),
      });
      const after = tracksOf(
        {
          [A]: buildWatchedMetrics(
            A,
            buildMetrics(100, { full: true, ...inFlight(1) }),
            buildMetrics(102, inFlight(1)),
          ),
        },
        before,
      );

      const { load, instanceCount, history } = roleLoad(after);
      expect(instanceCount).toBe(1);
      expect(load?.inFlight).toBe(1);
      expect(history.map(({ time, load: { inFlight } }) => [time, inFlight])).toEqual([
        [100, 1],
        [101, 11],
        [102, 1],
      ]);
    });

    it("drops a gone instance once its history falls out of the 15 minutes", () => {
      const before = tracksOf({
        [A]: buildWatchedMetrics(A, buildMetrics(100, { full: true })),
        [B]: buildWatchedMetrics(B, buildMetrics(100, { full: true })),
      });

      const stillKept = tracksOf(
        { [A]: buildWatchedMetrics(A, buildMetrics(100, { full: true }), buildMetrics(1000)) },
        before,
      );
      expect([...stillKept.keys()]).toEqual([A, B]);

      const dropped = tracksOf(
        { [A]: buildWatchedMetrics(A, buildMetrics(100, { full: true }), buildMetrics(1001)) },
        before,
      );
      expect([...dropped.keys()]).toEqual([A]);
    });

    it("drops a gone instance that sent nothing", () => {
      const before = tracksOf({ [A]: buildWatchedMetrics(A, buildMetrics(100, { full: true })), [B]: NO_METRICS });

      expect([...tracksOf({ [A]: before.get(A)?.metrics ?? NO_METRICS }, before).keys()]).toEqual([A]);
    });

    it("starts 15 minutes before the last second", () => {
      const tracks = tracksOf({
        [A]: buildWatchedMetrics(A, buildMetrics(100, { full: true }), buildMetrics(1000)),
        [B]: buildWatchedMetrics(B, buildMetrics(50, { full: true }), buildMetrics(60)),
      });

      expect(roleLoad(tracks).history[0]?.time).toBe(100);
    });
  });
});
