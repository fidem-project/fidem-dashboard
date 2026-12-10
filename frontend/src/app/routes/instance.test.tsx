import { act, screen, within } from "@testing-library/react";
import { describe, expect, it, onTestFinished, vi } from "vitest";

import { instancePath } from "@/config/paths";
import { metricsTopic } from "@/entities/metrics/metrics-store";
import type { InstanceMetrics, Registry } from "@/protocol.gen";
import { buildCommand, buildEvent, buildEventHandler, buildManifest, buildQuery } from "@/testing/build-manifest";
import { buildMetrics, buildOperation, durations, snapshotOf } from "@/testing/build-metrics";
import { buildRoleManifest, registryOfWeb } from "@/testing/build-registry";
import { legendValues, plottedSeries } from "@/testing/fake-uplot";
import { renderApp } from "@/testing/render-app";

const INSTANCE = "web-1:41";
const HASH = "9f2c4e1a7b3d5f6071e2";
const PATH = instancePath({ app: "wallets", version: "1.4.0", role: "web" }, INSTANCE);
const METRICS_TOPIC = metricsTopic(INSTANCE);

const MANIFEST = buildManifest({
  commands: [buildCommand("transfer")],
  queries: [buildQuery("balance")],
  events: [buildEvent("transfer_made", { handlers: [buildEventHandler("record_activity")] })],
});

/** `web` running the instance. */
const RUNNING = registryOfWeb(buildRoleManifest(HASH, [INSTANCE]));

/** Ten seconds of load: transfers, balances and the handler of their events, all started at 100. */
const WINDOW = [
  snapshotOf(
    INSTANCE,
    buildMetrics(100, {
      full: true,
      operations: [
        buildOperation("transfer"),
        buildOperation("balance", { kind: "query_handler" }),
        buildOperation("transfer_made.record_activity", { kind: "event_handler" }),
      ],
      cpu_seconds: 10,
    }),
  ),
  snapshotOf(
    INSTANCE,
    buildMetrics(110, {
      operations: [
        buildOperation("transfer", { started: 52, succeeded: 45, failed: 5, durations: durations({ 2: 50 }) }),
        buildOperation("balance", {
          kind: "query_handler",
          started: 20,
          succeeded: 20,
          durations: durations({ 0: 20 }),
        }),
        buildOperation("transfer_made.record_activity", {
          kind: "event_handler",
          started: 11,
          succeeded: 10,
          durations: durations({ 3: 10 }),
        }),
      ],
      cpu_seconds: 15,
      loop_lag_max: 0.012,
    }),
  ),
];

/** Opens the page by a direct link with the server connected, the snapshot of the registry and the window sent. */
async function openInstance(window: readonly InstanceMetrics[] | "not-found" = WINDOW, registry: Registry = RUNNING) {
  const app = renderApp(PATH);
  app.server.acceptConnection();
  await app.server.sendRegistry(registry);
  await app.server.acceptMetrics(INSTANCE, window);
  return app;
}

/** The term of a figure with its value. */
function figure(term: string): HTMLElement | null {
  return screen.getByText(term, { selector: "dt" }).closest("div");
}

/** The series of a chart by their labels. */
function chart(title: string) {
  return plottedSeries(screen.getByRole("img", { name: title }));
}

/** The last values of a chart by the labels of their series. */
function legend(title: string) {
  return legendValues(screen.getByRole("img", { name: title }));
}

const CHARTS = ["Operations per second", "In flight", "Duration", "Event loop lag", "CPU", "Memory"];

describe("Instance", () => {
  it("shows the instance under the way back to its role, on the manifest of the instance", async () => {
    await openInstance();

    expect(screen.getByRole("heading", { level: 1, name: INSTANCE })).toBeInTheDocument();
    const breadcrumbs = screen.getByRole("navigation", { name: "Breadcrumbs" });
    expect(within(breadcrumbs).getByRole("link", { name: "web" })).toHaveAttribute(
      "href",
      `/apps/wallets/1.4.0/web?manifest=${HASH}`,
    );
  });

  it("shows the load of the instance over the last 10 seconds", async () => {
    await openInstance();

    expect(figure("Operations/s")).toHaveTextContent("8.0");
    expect(figure("Errors/s")).toHaveTextContent("0.5");
    expect(figure("In flight")).toHaveTextContent("3");
    expect(figure("Deliveries in flight")).toHaveTextContent("1");
    expect(figure("p50")).toHaveTextContent("≤ 4 ms");
    expect(figure("p95")).toHaveTextContent("≤ 8 ms");
    expect(figure("Event loop lag")).toHaveTextContent("12 ms");
    expect(figure("CPU")).toHaveTextContent("50%");
    expect(figure("Memory")).toHaveTextContent("100.0 MiB");
  });

  it("updates the load with each snapshot", async () => {
    const { server } = await openInstance();

    // From 100, the last snapshot at least 10 seconds older: 11 CPU seconds in 11 seconds.
    await server.sendMetrics(snapshotOf(INSTANCE, buildMetrics(111, { cpu_seconds: 21, memory_bytes: null })));

    expect(figure("CPU")).toHaveTextContent("100%");
    expect(figure("Memory")).toHaveTextContent("—");
  });

  describe("charts", () => {
    it("draw the load at each snapshot, the last point as the figures show it", async () => {
      await openInstance();

      expect(screen.getAllByRole("img").map((image) => image.getAttribute("aria-label"))).toEqual(CHARTS);
      // The first snapshot has nothing to count the rates from.
      expect(chart("Operations per second")).toMatchObject({ "Operations/s": [null, 8], "Errors/s": [null, 0.5] });
      expect(chart("In flight")).toMatchObject({ Operations: [0, 3], Deliveries: [0, 1] });
      expect(chart("Duration")).toMatchObject({ p50: [null, 2], p95: [null, 3] });
      expect(chart("Event loop lag")).toMatchObject({ Lag: [0, 12] });
      expect(chart("CPU")).toMatchObject({ CPU: [null, 50] });
      expect(chart("Memory")).toMatchObject({ Memory: [100, 100] });
      expect(legend("Operations per second")).toMatchObject({
        "Operations/s": "8.0",
        "Errors/s": "0.5",
      });
    });

    it("add a point with each snapshot", async () => {
      const { server } = await openInstance();

      await server.sendMetrics(snapshotOf(INSTANCE, buildMetrics(111, { cpu_seconds: 21, memory_bytes: null })));

      expect(chart("CPU")).toMatchObject({ CPU: [null, 50, 100] });
      expect(chart("Memory")).toMatchObject({ Memory: [100, 100, null] });
      expect(legend("Memory")).toMatchObject({ Memory: "—" });
    });

    it("draw a percentile above the last bound at the bound and tell it apart in the legend", async () => {
      const { server } = await openInstance();

      await server.sendMetrics(
        snapshotOf(
          INSTANCE,
          buildMetrics(120, {
            operations: [
              buildOperation("transfer", {
                started: 53,
                succeeded: 46,
                failed: 5,
                durations: durations({ 2: 50, 17: 1 }),
              }),
            ],
          }),
        ),
      );

      // From 110 the one transfer that finished took longer than the last bound.
      expect(chart("Duration")).toMatchObject({ p95: [null, 3, Math.log2(60_000)] });
      expect(legend("Duration")).toMatchObject({
        p50: "> 60 s",
        p95: "> 60 s",
      });
    });

    it("start afresh when the agent restarts", async () => {
      const { server } = await openInstance();

      await server.sendMetrics(snapshotOf(INSTANCE, buildMetrics(5, { full: true })));

      expect(chart("CPU")).toMatchObject({ CPU: [null] });
    });
  });

  it("lists the operations from the most frequent and links them once the manifest loads", async () => {
    const { server } = await openInstance();

    const [, ...rows] = within(screen.getByRole("table", { name: "Operations" })).getAllByRole("row");
    expect(rows.map((row) => row.textContent)).toEqual([
      "transfercommand5.00.52≤ 4 ms≤ 4 ms",
      "balancequery2.00.00≤ 1 ms≤ 1 ms",
      "transfer_made.record_activityevent handler1.00.01≤ 8 ms≤ 8 ms",
    ]);
    expect(within(screen.getByRole("table", { name: "Operations" })).queryByRole("link")).not.toBeInTheDocument();

    await server.sendManifest(HASH, MANIFEST);

    const table = screen.getByRole("table", { name: "Operations" });
    expect(within(table).getByRole("link", { name: "transfer" })).toHaveAttribute(
      "href",
      `/apps/wallets/1.4.0/web/commands/transfer?manifest=${HASH}`,
    );
    expect(within(table).getByRole("link", { name: "balance" })).toHaveAttribute(
      "href",
      `/apps/wallets/1.4.0/web/queries/balance?manifest=${HASH}`,
    );
    expect(within(table).getByRole("link", { name: "transfer_made.record_activity" })).toHaveAttribute(
      "href",
      `/apps/wallets/1.4.0/web/events/transfer_made?manifest=${HASH}#handler-record_activity`,
    );
  });

  it("leaves the name of an operation the manifest does not declare as text", async () => {
    const { server } = await openInstance();

    await server.sendManifest(HASH, buildManifest({ commands: [buildCommand("transfer")] }));

    const table = screen.getByRole("table", { name: "Operations" });
    expect(
      within(table)
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(["transfer"]);
  });

  describe("when the instance is not connected", () => {
    it("tells so for an instance of another role", async () => {
      const registry: Registry = {
        applications: [
          {
            name: "wallets",
            versions: [
              {
                version: "1.4.0",
                roles: [{ name: "worker", manifests: [buildRoleManifest(HASH, [INSTANCE])] }],
              },
            ],
          },
        ],
      };

      await openInstance([], registry);

      expect(screen.getByText("This instance is not connected.")).toBeInTheDocument();
    });

    it("keeps the load and the manifest of the links once the instance is gone", async () => {
      const { server } = await openInstance();

      await server.sendRegistry(registryOfWeb());

      expect(screen.getByText("This instance is not connected.")).toBeInTheDocument();
      expect(figure("Operations/s")).toHaveTextContent("8.0");
      expect(screen.getByRole("link", { name: "web" })).toHaveAttribute(
        "href",
        `/apps/wallets/1.4.0/web?manifest=${HASH}`,
      );
    });

    it("waits for the instance the server does not know and shows its load once it connects", async () => {
      const { server } = await openInstance("not-found", registryOfWeb());

      expect(screen.getByText("This instance is not connected.")).toBeInTheDocument();
      expect(screen.queryByText(/not found/i)).not.toBeInTheDocument();

      await server.sendRegistry(RUNNING);
      for (const snapshot of WINDOW) {
        await server.sendMetrics(snapshot);
      }

      expect(screen.queryByText("This instance is not connected.")).not.toBeInTheDocument();
      expect(figure("Operations/s")).toHaveTextContent("8.0");
    });
  });

  describe("when the instance sends no metrics", () => {
    it("tells so 5 seconds after the page opens, until a snapshot comes", async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      onTestFinished(() => {
        vi.useRealTimers();
      });
      const { server } = await openInstance([]);
      expect(screen.getByText("Waiting for the load…")).toBeInTheDocument();
      expect(screen.queryByRole("img")).not.toBeInTheDocument();

      act(() => {
        vi.advanceTimersByTime(5_000);
      });
      expect(screen.getByText("The instance reports no load.")).toBeInTheDocument();

      await server.sendMetrics(snapshotOf(INSTANCE, buildMetrics(100, { full: true })));
      expect(screen.queryByText("The instance reports no load.")).not.toBeInTheDocument();
      expect(figure("Operations/s")).toHaveTextContent("—");
    });
  });

  describe("on a new connection", () => {
    it("subscribes again and replaces the load with the new window", async () => {
      const { server } = await openInstance();
      server.dropConnection();

      act(() => {
        window.dispatchEvent(new Event("online"));
      });
      server.acceptConnection();
      await server.acceptMetrics(INSTANCE, [
        snapshotOf(INSTANCE, buildMetrics(200, { full: true, cpu_seconds: 20 })),
        snapshotOf(INSTANCE, buildMetrics(210, { cpu_seconds: 21 })),
      ]);

      expect(server.paramsOf("subscribe")).toContainEqual(METRICS_TOPIC);
      expect(figure("CPU")).toHaveTextContent("10%");
      expect(figure("Operations/s")).toHaveTextContent("0.0");
    });
  });

  it("unsubscribes when the user leaves the page", async () => {
    const { user, server } = await openInstance();

    // To the catalog of the role, which watches no metrics, unlike Applications, which watches the instance itself.
    const breadcrumbs = screen.getByRole("navigation", { name: "Breadcrumbs" });
    await user.click(within(breadcrumbs).getByRole("link", { name: "web" }));
    await server.sendManifest(HASH, MANIFEST);

    expect(screen.getByRole("heading", { level: 1, name: "web" })).toBeInTheDocument();
    expect(server.metricsSubscriptions).toEqual([]);
  });
});
