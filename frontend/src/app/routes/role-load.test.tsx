import { act, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";

import { loadPath, manifestSearch } from "@/config/paths";
import type { InstanceMetrics, Registry } from "@/protocol.gen";
import { buildCommand, buildManifest } from "@/testing/build-manifest";
import { buildMetrics, buildOperation, snapshotAtUptime } from "@/testing/build-metrics";
import { buildRoleManifest, registryOfWeb, WEB_PATH } from "@/testing/build-registry";
import { plottedSeries } from "@/testing/fake-uplot";
import { renderApp } from "@/testing/render-app";

const A = "web-1:41";
const B = "web-2:42";
const HASH = "9f2c4e1a7b3d5f6071e2";
const OTHER_HASH = "4b1d0c9e8f7a6b5c4d3e";
const PATH = loadPath({ app: "wallets", version: "1.4.0", role: "web" });

/** `web` with an instance on each of two manifests, the one of `A` the default. */
const RUNNING = registryOfWeb(buildRoleManifest(HASH, [A]), buildRoleManifest(OTHER_HASH, [B]));

interface Transfers {
  readonly finished: number;
  readonly inFlight: number;
  readonly cpuSeconds: number;
  /** When the instance sends its snapshots, from 100. */
  readonly phase: number;
}

/** Ten seconds of transfers, each snapshot received at its `uptime`. */
function windowOf(instance: string, { finished, inFlight, cpuSeconds, phase }: Transfers): InstanceMetrics[] {
  return [
    buildMetrics(100 + phase, { full: true, operations: [buildOperation("transfer")] }),
    buildMetrics(110 + phase, {
      operations: [buildOperation("transfer", { started: finished + inFlight, succeeded: finished })],
      cpu_seconds: cpuSeconds,
    }),
  ].map((metrics) => snapshotAtUptime(instance, metrics));
}

/** 4 operations per second, 2 in flight, 50% CPU. */
const WINDOW_A = windowOf(A, { finished: 40, inFlight: 2, cpuSeconds: 5, phase: 0 });
/** 2 operations per second, 1 in flight, 20% CPU, half a second after `A`. */
const WINDOW_B = windowOf(B, { finished: 20, inFlight: 1, cpuSeconds: 2, phase: 0.5 });

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  onTestFinished(() => {
    vi.useRealTimers();
  });
});

/** The tab counts the load once a second. */
async function recount() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1_000);
  });
}

/** Opens the tab by a direct link with the server connected, the snapshot of the registry and the windows sent. */
async function openLoad(
  { path = PATH, registry = RUNNING }: { path?: string; registry?: Registry } = {},
  windows: Readonly<Record<string, readonly InstanceMetrics[]>> = { [A]: WINDOW_A, [B]: WINDOW_B },
) {
  const app = renderApp(path);
  app.server.acceptConnection();
  await app.server.sendRegistry(registry);
  for (const [instance, window] of Object.entries(windows)) {
    await app.server.acceptMetrics(instance, window);
  }
  await recount();
  return app;
}

function figure(term: string): HTMLElement | null {
  return screen.getByText(term, { selector: "dt" }).closest("div");
}

function inFlightChart() {
  return plottedSeries(screen.getByRole("img", { name: "In flight" }));
}

describe("Role load", () => {
  it("adds up the load of the instances of the role, whatever code they run", async () => {
    await openLoad();

    expect(figure("Instances")).toHaveTextContent("2");
    expect(figure("Operations/s")).toHaveTextContent("6.0");
    expect(figure("In flight")).toHaveTextContent("3");
    expect(figure("CPU")).toHaveTextContent("70%");
    expect(figure("Memory")).toHaveTextContent("200.0 MiB");
  });

  it("draws the sum at each second, the last point as the figures show it", async () => {
    await openLoad();

    // `A` from 100 to 110, `B` from 100.5 to 110.5: each second takes the last point of each by then.
    expect(inFlightChart()).toMatchObject({ Operations: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 3] });
  });

  it("shows no manifest switcher and does not wait for the manifest", async () => {
    await openLoad();

    expect(screen.queryByRole("navigation", { name: "Manifests" })).not.toBeInTheDocument();
    expect(screen.queryByText("Loading the manifest…")).not.toBeInTheDocument();
    const tabs = screen.getByRole("navigation", { name: "Role views" });
    expect(within(tabs).getByRole("link", { name: "Load" })).toHaveAttribute("aria-current", "page");
  });

  it("tells nothing about a manifest no instance runs", async () => {
    await openLoad({ path: `${PATH}${manifestSearch("0000000000")}` });

    expect(screen.queryByText(/No instances run this manifest/)).not.toBeInTheDocument();
    expect(figure("Instances")).toHaveTextContent("2");
  });

  it("connects before it shows anything", () => {
    renderApp(PATH);

    expect(screen.getAllByText("Connecting…").length).toBeGreaterThan(0);
    expect(screen.queryByText("Waiting for the load…")).not.toBeInTheDocument();
  });

  it("links the operations to the manifest the other tabs show", async () => {
    const { server } = await openLoad({ path: `${PATH}${manifestSearch(OTHER_HASH)}` });

    const tabs = screen.getByRole("navigation", { name: "Role views" });
    expect(within(tabs).getByRole("link", { name: "Catalog" })).toHaveAttribute(
      "href",
      `${WEB_PATH}${manifestSearch(OTHER_HASH)}`,
    );
    const table = screen.getByRole("table", { name: "Operations" });
    expect(within(table).getByRole("row", { name: /transfer/ })).toHaveTextContent("transfercommand6.0");
    expect(within(table).queryByRole("link")).not.toBeInTheDocument();

    await server.sendManifest(OTHER_HASH, buildManifest({ commands: [buildCommand("transfer")] }));

    expect(
      within(screen.getByRole("table", { name: "Operations" })).getByRole("link", { name: "transfer" }),
    ).toHaveAttribute("href", `${WEB_PATH}/commands/transfer${manifestSearch(OTHER_HASH)}`);
  });

  describe("when an instance is gone", () => {
    it("leaves it out of the figures and keeps it on the charts up to its last snapshot", async () => {
      const { server } = await openLoad();

      await server.sendRegistry(registryOfWeb(buildRoleManifest(HASH, [A])));
      await server.sendMetrics(snapshotAtUptime(A, buildMetrics(112, { cpu_seconds: 5 })));
      await recount();

      expect(server.metricsSubscriptions).toEqual([A]);
      expect(figure("Instances")).toHaveTextContent("1");
      // The 40 transfers of `A` over its 12 seconds from 100.
      expect(figure("Operations/s")).toHaveTextContent("3.3");
      expect(inFlightChart()).toMatchObject({ Operations: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 3, 2] });
    });

    it("keeps the charts when the role is gone", async () => {
      const { server } = await openLoad();

      await server.sendRegistry(registryOfWeb());
      await recount();

      expect(screen.getByText(/This role is not running/)).toBeInTheDocument();
      expect(screen.queryByText("Operations/s", { selector: "dt" })).not.toBeInTheDocument();
      // `A` sent its last snapshot at 110, `B` at 110.5.
      expect(inFlightChart()).toMatchObject({ Operations: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 1] });
    });
  });

  it("subscribes to a new instance and adds it", async () => {
    const { server } = await openLoad({ registry: registryOfWeb(buildRoleManifest(HASH, [A])) }, { [A]: WINDOW_A });
    expect(figure("Instances")).toHaveTextContent("1");

    await server.sendRegistry(RUNNING);
    await server.acceptMetrics(B, WINDOW_B);
    await recount();

    expect(server.metricsSubscriptions).toEqual([A, B]);
    expect(figure("Instances")).toHaveTextContent("2");
  });

  it("tells when the role sends no load 5 seconds after the tab opens", async () => {
    await openLoad({ registry: registryOfWeb(buildRoleManifest(HASH, [A])) }, { [A]: [] });
    expect(screen.getByText("Waiting for the load…")).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(5_000);
    });

    expect(screen.getByText("The role reports no load.")).toBeInTheDocument();
  });

  it("tells when the role is not running, without waiting for its load", async () => {
    await openLoad({ registry: registryOfWeb() }, {});

    expect(screen.getByText(/This role is not running/)).toBeInTheDocument();
    expect(screen.queryByText("Waiting for the load…")).not.toBeInTheDocument();
  });

  it("subscribes again and requests the windows on a new connection", async () => {
    const { server } = await openLoad();
    const windowRequests = server.paramsOf("get_metrics").length;
    server.dropConnection();

    act(() => {
      window.dispatchEvent(new Event("online"));
    });
    server.acceptConnection();
    await server.acceptMetrics(A, WINDOW_A);
    await server.acceptMetrics(B, WINDOW_B);

    expect(server.metricsSubscriptions).toEqual([A, B]);
    expect(server.paramsOf("get_metrics").slice(windowRequests)).toEqual(
      expect.arrayContaining([{ instance: A }, { instance: B }]),
    );
  });

  it("unsubscribes from every instance when the user leaves the tab", async () => {
    const { user, server } = await openLoad();

    const tabs = screen.getByRole("navigation", { name: "Role views" });
    await user.click(within(tabs).getByRole("link", { name: "Catalog" }));
    await server.sendManifest(HASH, buildManifest());

    expect(server.metricsSubscriptions).toEqual([]);
  });
});
