import { act, screen, within } from "@testing-library/react";
import { describe, expect, it, onTestFinished, vi } from "vitest";

import { instanceOperationsPath, instancePath, operationPath } from "@/config/paths";
import type { OperationSummary, Registry } from "@/protocol.gen";
import { buildCommand, buildEvent, buildEventHandler, buildManifest, buildQuery } from "@/testing/build-manifest";
import { buildMetrics, snapshotOf } from "@/testing/build-metrics";
import {
  buildOperationSummary,
  CONNECTED_AT,
  operationsOf,
  runningOperation,
  freezeClock,
  STARTED_AT,
} from "@/testing/build-operations";
import { buildRoleManifest, registryOfWeb } from "@/testing/build-registry";
import { renderApp } from "@/testing/render-app";

const INSTANCE = "web-1:41";
const HASH = "9f2c4e1a7b3d5f6071e2";
const ROLE = { app: "wallets", version: "1.4.0", role: "web" };
const PATH = instanceOperationsPath(ROLE, INSTANCE);

const MANIFEST = buildManifest({
  commands: [buildCommand("transfer")],
  queries: [buildQuery("balance")],
  events: [buildEvent("transfer_made", { handlers: [buildEventHandler("record_activity")] })],
});

/** `web` running the instance. */
const RUNNING = registryOfWeb(buildRoleManifest(HASH, [INSTANCE]));
/** The connection of the agent after a restart of its process. */
const RESTARTED_AT = "2026-12-11T11:00:00.000Z";
/** `web` running another instance only. */
const GONE = registryOfWeb(buildRoleManifest(HASH, ["web-2:42"]));

/** Opens the tab by a direct link with the server connected and the snapshot of the registry sent. */
async function openOperations({ search = "", registry = RUNNING }: { search?: string; registry?: Registry } = {}) {
  const app = renderApp(`${PATH}${search}`);
  app.server.acceptConnection();
  await app.server.sendRegistry(registry);
  await app.server.acceptOperationsSubscription(INSTANCE);
  return app;
}

/** Opens the tab, sends the list and the manifest of the instance. */
async function openList(operations: readonly OperationSummary[], { search = "" }: { search?: string } = {}) {
  const app = await openOperations({ search });
  await app.server.sendOperations(operationsOf(INSTANCE, operations));
  await app.server.sendManifest(HASH, MANIFEST);
  return app;
}

/** The cells of each row of the list, as text, from the top. */
function rows(): string[][] {
  const table = screen.getByRole("table", { name: "Operations" });
  return within(table)
    .getAllByRole("row")
    .slice(1)
    .map((row) => [...row.querySelectorAll("th, td")].map((cell) => cell.textContent));
}

/** The numbers of the rows of the list, from the top. */
function shownIds(): string[] {
  return rows().map(([started]) => started?.split(" ")[0] ?? "");
}

describe("Instance operations", () => {
  describe("tabs", () => {
    it("mark Operations as the current tab and lead to the load", async () => {
      await openOperations();

      const tabs = screen.getByRole("navigation", { name: "Instance views" });
      expect(within(tabs).getByRole("link", { name: "Operations" })).toHaveAttribute("aria-current", "page");
      expect(within(tabs).getByRole("link", { name: "Load" })).toHaveAttribute("href", instancePath(ROLE, INSTANCE));
    });

    it("watch the operations on Operations and the metrics on Load, one at a time", async () => {
      const { user, server } = await openOperations();
      expect(server.operationsSubscriptions).toEqual([INSTANCE]);
      expect(server.metricsSubscriptions).toEqual([]);

      await user.click(screen.getByRole("link", { name: "Load" }));
      expect(server.operationsSubscriptions).toEqual([]);
      expect(server.metricsSubscriptions).toEqual([INSTANCE]);

      await user.click(screen.getByRole("link", { name: "Operations" }));
      expect(server.operationsSubscriptions).toEqual([INSTANCE]);
      expect(server.metricsSubscriptions).toEqual([]);
    });

    it("keep the manifest of the instance once it is gone", async () => {
      const app = renderApp(instancePath(ROLE, INSTANCE));
      app.server.acceptConnection();
      await app.server.sendRegistry(RUNNING);
      await app.server.acceptMetrics(INSTANCE, [snapshotOf(INSTANCE, buildMetrics(100, { full: true }))]);
      await app.server.sendRegistry(GONE);

      await app.user.click(screen.getByRole("link", { name: "Operations" }));
      await app.server.acceptOperationsSubscription(INSTANCE);
      await app.server.sendOperations(operationsOf(INSTANCE, [buildOperationSummary(1)]));
      await app.server.sendManifest(HASH, MANIFEST);

      expect(screen.getByRole("link", { name: "transfer" })).toHaveAttribute(
        "href",
        `/apps/wallets/1.4.0/web/commands/transfer?manifest=${HASH}`,
      );
    });
  });

  describe("list", () => {
    it("shows the operations newest first with their number, start, kind, name, status, duration, steps and error", async () => {
      await openList([
        buildOperationSummary(1),
        buildOperationSummary(2, {
          kind: "query_handler",
          name: "balance",
          status: "failed",
          duration: 1.2391,
          error_type: "wallets.UnknownWalletError",
          steps: 1000,
          dropped_steps: 42,
        }),
      ]);

      expect(rows()).toEqual([
        ["#2 14:03:21.123", "query", "balance", "failed", "1.24 s", "1000 +42 dropped", "wallets.UnknownWalletError"],
        ["#1 14:03:21.123", "command", "transfer", "succeeded", "12 ms", "5", ""],
      ]);
      expect(screen.getByText("Keeps the last 200 finished operations.")).toBeInTheDocument();
    });

    it("shows the full date of the start in the tooltip", async () => {
      await openList([buildOperationSummary(1)]);

      const start = screen.getByText("14:03:21.123");
      expect(start).toHaveAttribute("title", new Date(STARTED_AT * 1000).toLocaleString());
      expect(start).toHaveAttribute("datetime", new Date(STARTED_AT * 1000).toISOString());
    });

    it("leads the names to their pages on the manifest of the instance, and an unknown one nowhere", async () => {
      await openList([
        buildOperationSummary(1),
        buildOperationSummary(2, { kind: "event_handler", name: "transfer_made.record_activity" }),
        buildOperationSummary(3, { name: "withdraw" }),
      ]);

      expect(screen.getByRole("link", { name: "transfer" })).toHaveAttribute(
        "href",
        `/apps/wallets/1.4.0/web/commands/transfer?manifest=${HASH}`,
      );
      expect(screen.getByRole("link", { name: "transfer_made.record_activity" })).toHaveAttribute(
        "href",
        `/apps/wallets/1.4.0/web/events/transfer_made?manifest=${HASH}#handler-record_activity`,
      );
      expect(screen.queryByRole("link", { name: "withdraw" })).not.toBeInTheDocument();
      expect(screen.getByText("withdraw")).toBeInTheDocument();
    });

    it("leads the number to the page of the operation, and back to the filtered list", async () => {
      const { server, user, router } = await openList([runningOperation(1), buildOperationSummary(2)], {
        search: "?status=running",
      });
      const link = screen.getByRole("link", { name: /^#1 / });
      expect(link).toHaveAttribute("href", operationPath(ROLE, INSTANCE, CONNECTED_AT, 1));

      await user.click(link);
      expect(screen.getByRole("heading", { name: "Operation #1" })).toBeInTheDocument();

      await act(async () => {
        await router.navigate(-1);
      });
      await server.acceptOperationsSubscription(INSTANCE);
      await server.sendOperations(operationsOf(INSTANCE, [runningOperation(1), buildOperationSummary(2)]));
      expect(router.state.location.search).toBe("?status=running");
      expect(shownIds()).toEqual(["#1"]);
    });

    it("shows the names as text until the manifest loads", async () => {
      const { server } = await openOperations();
      await server.sendOperations(operationsOf(INSTANCE, [buildOperationSummary(1)]));

      expect(screen.getByText("transfer")).toBeInTheDocument();
      expect(screen.queryByRole("link", { name: "transfer" })).not.toBeInTheDocument();
    });

    it("updates with each notification", async () => {
      const { server } = await openList([runningOperation(1)]);

      await server.sendOperations(
        operationsOf(INSTANCE, [buildOperationSummary(1), runningOperation(2)], { full: false }),
      );

      expect(shownIds()).toEqual(["#2", "#1"]);
      expect(rows()[1]?.[3]).toBe("succeeded");
    });
  });

  describe("running operation", () => {
    it("counts its duration by the clock of the browser each second, and no steps", async () => {
      freezeClock(2.5);
      await openList([runningOperation(1)]);
      expect(rows()[0]?.slice(3)).toEqual(["running", "2.50 s", "—", ""]);

      act(() => {
        vi.advanceTimersByTime(1_000);
      });
      expect(rows()[0]?.[4]).toBe("3.50 s");
    });

    it("lasts no less than nothing when the clock of the browser is behind", async () => {
      freezeClock(-3);
      await openList([runningOperation(1)]);

      expect(rows()[0]?.[4]).toBe("0.0 ms");
    });

    it("has no duration once the instance is gone, and the list stays", async () => {
      const { server } = await openList([runningOperation(1), buildOperationSummary(2)]);

      await server.sendRegistry(GONE);

      expect(screen.getByText("This instance is not connected.")).toBeInTheDocument();
      expect(rows().map((row) => row.slice(3, 5))).toEqual([
        ["succeeded", "12 ms"],
        ["running", "—"],
      ]);
    });
  });

  describe("filters", () => {
    const LIST = [
      buildOperationSummary(1),
      runningOperation(2),
      buildOperationSummary(3, { status: "failed", error_type: "ValueError" }),
      buildOperationSummary(4, { status: "cancelled", error_type: "CancelledError" }),
      buildOperationSummary(5, { kind: "query_handler", name: "balance", status: "failed" }),
    ];

    it("show the running operations by Running and the failed ones by Failed, and write it in the address", async () => {
      const { user, router } = await openList(LIST);

      await user.click(screen.getByRole("radio", { name: "Running" }));
      expect(shownIds()).toEqual(["#2"]);
      expect(router.state.location.search).toBe("?status=running");

      await user.click(screen.getByRole("radio", { name: "Failed" }));
      expect(shownIds()).toEqual(["#5", "#3"]);
      expect(router.state.location.search).toBe("?status=failed");

      await user.click(screen.getByRole("radio", { name: "All" }));
      expect(shownIds()).toEqual(["#5", "#4", "#3", "#2", "#1"]);
      expect(router.state.location.search).toBe("");
    });

    it("keep the status when the pressed one is pressed again", async () => {
      const { user } = await openList(LIST, { search: "?status=running" });

      await user.click(screen.getByRole("radio", { name: "Running" }));

      expect(screen.getByRole("radio", { name: "Running" })).toBeChecked();
      expect(shownIds()).toEqual(["#2"]);
    });

    it("are read from the address together", async () => {
      await openList(LIST, { search: "?status=failed&operation=balance" });
      expect(screen.getByRole("radio", { name: "Failed" })).toBeChecked();
      expect(screen.getByRole("combobox", { name: "Operation" })).toHaveTextContent("balance");
      expect(shownIds()).toEqual(["#5"]);
    });

    it("count an unknown status as all", async () => {
      await openList(LIST, { search: "?status=cancelled" });

      expect(screen.getByRole("radio", { name: "All" })).toBeChecked();
      expect(shownIds()).toHaveLength(5);
    });

    it("offer the operations of the manifest by kind and filter by the chosen name", async () => {
      const { user, router } = await openList(LIST);

      await user.click(screen.getByRole("combobox", { name: "Operation" }));
      const listbox = screen.getByRole("listbox");
      expect(
        within(listbox)
          .getAllByRole("group")
          .map((group) => group.textContent),
      ).toEqual(["Commandstransfer", "Queriesbalance", "Event handlerstransfer_made.record_activity"]);

      await user.click(within(listbox).getByRole("option", { name: "balance" }));
      expect(shownIds()).toEqual(["#5"]);
      expect(router.state.location.search).toBe("?operation=balance");

      await user.click(screen.getByRole("combobox", { name: "Operation" }));
      await user.click(screen.getByRole("option", { name: "All operations" }));
      expect(shownIds()).toHaveLength(5);
      expect(router.state.location.search).toBe("");
    });

    it("offer the names of the list until the manifest loads", async () => {
      const { user, server } = await openOperations();
      await server.sendOperations(operationsOf(INSTANCE, LIST));

      await user.click(screen.getByRole("combobox", { name: "Operation" }));

      expect(
        within(screen.getByRole("listbox"))
          .getAllByRole("group")
          .map((group) => group.textContent),
      ).toEqual(["Commandstransfer", "Queriesbalance"]);
    });

    it("keep the name of the address among the choices when the manifest does not declare it", async () => {
      const { user } = await openList(LIST, { search: "?operation=withdraw" });
      expect(screen.getByText("No operations match the filters.")).toBeInTheDocument();

      await user.click(screen.getByRole("combobox", { name: "Operation" }));

      expect(screen.getByRole("option", { name: "withdraw" })).toHaveAttribute("aria-selected", "true");
    });

    it("match the operations of every kind with the name", async () => {
      await openList([buildOperationSummary(1, { name: "balance" }), ...LIST.slice(1)], {
        search: "?operation=balance",
      });

      expect(shownIds()).toEqual(["#5", "#1"]);
    });
  });

  describe("states", () => {
    it("connect first", () => {
      renderApp(PATH);

      expect(within(screen.getByRole("main")).getByText("Connecting…")).toBeInTheDocument();
    });

    it("wait for the list 5 seconds, then tell the instance reports none until a list comes", async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      onTestFinished(() => {
        vi.useRealTimers();
      });
      const { server } = await openOperations();
      expect(screen.getByText("Waiting for operations…")).toBeInTheDocument();

      act(() => {
        vi.advanceTimersByTime(5_000);
      });
      expect(screen.queryByText("Waiting for operations…")).not.toBeInTheDocument();
      expect(screen.getByText("The instance reports no operations.")).toBeInTheDocument();

      await server.sendOperations(operationsOf(INSTANCE, []));
      expect(screen.queryByText("The instance reports no operations.")).not.toBeInTheDocument();
      expect(screen.getByText("No operation has run yet.")).toBeInTheDocument();
    });

    it("do not wait for an instance that is not connected", async () => {
      await openOperations({ registry: GONE });

      expect(screen.getByText("This instance is not connected.")).toBeInTheDocument();
      expect(screen.queryByText("Waiting for operations…")).not.toBeInTheDocument();
    });

    it("tell when no operation matches the filters", async () => {
      await openList([buildOperationSummary(1)], { search: "?status=running" });

      expect(screen.getByText("No operations match the filters.")).toBeInTheDocument();
      expect(screen.queryByRole("table")).not.toBeInTheDocument();
    });
  });

  describe("on a new connection", () => {
    it("subscribes again and takes the list the server sends", async () => {
      const { server } = await openList([buildOperationSummary(1)]);
      server.dropConnection();

      act(() => {
        window.dispatchEvent(new Event("online"));
      });
      server.acceptConnection();
      await server.acceptOperationsSubscription(INSTANCE);
      await server.sendOperations(operationsOf(INSTANCE, [buildOperationSummary(1), buildOperationSummary(2)]));

      expect(server.operationsSubscriptions).toEqual([INSTANCE]);
      expect(shownIds()).toEqual(["#2", "#1"]);
    });

    it("of the agent replaces the list with the full state of the new connection", async () => {
      const { server } = await openList([buildOperationSummary(41), runningOperation(42)]);

      await server.sendOperations(operationsOf(INSTANCE, [runningOperation(1)], { connectedAt: RESTARTED_AT }));

      expect(shownIds()).toEqual(["#1"]);
    });
  });
});
