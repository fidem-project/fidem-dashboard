import { act, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { instanceOperationsPath, operationPath } from "@/config/paths";
import { operationTopic } from "@/entities/operations/operations-store";
import { OPERATION_NOT_FOUND } from "@/lib/rpc-errors";
import type { OperationStep, OperationSummary, Registry } from "@/protocol.gen";
import {
  buildOperationSummary,
  buildStep,
  CONNECTED_AT,
  operationOf,
  operationsOf,
  rootStep,
  runningOperation,
  freezeClock,
} from "@/testing/build-operations";
import { buildCommand, buildGuard, buildManifest } from "@/testing/build-manifest";
import { registryOfWeb } from "@/testing/build-registry";
import { renderApp } from "@/testing/render-app";

const INSTANCE = "web-1:41";
const HASH = "9f2c4e1a7b3d5f6071e2";
const ROLE = { app: "wallets", version: "1.4.0", role: "web" };
const REF = { instance: INSTANCE, connectedAt: CONNECTED_AT, id: 42 };
const PATH = operationPath(ROLE, INSTANCE, CONNECTED_AT, 42);
/** The connection of the agent after it connected again. */
const RECONNECTED_AT = "2026-12-11T11:00:00.000Z";

/** A command `transfer` that succeeded in 12 ms. */
const SUCCEEDED = buildOperationSummary(42);
const RUNNING = runningOperation(42);

/** `web` running the instance on the connection. */
function runningOn(connectedAt: string): Registry {
  return registryOfWeb({ hash: HASH, instances: [{ id: INSTANCE, connected_at: connectedAt, allow_execute: false }] });
}

/** `web` running another instance only. */
const GONE = registryOfWeb({
  hash: HASH,
  instances: [{ id: "web-2:42", connected_at: CONNECTED_AT, allow_execute: false }],
});

/** Opens the page by a direct link with the server connected and the snapshot of the registry sent. */
async function openPage({
  path = PATH,
  registry = runningOn(CONNECTED_AT),
}: { path?: string; registry?: Registry } = {}) {
  const app = renderApp(path);
  app.server.acceptConnection();
  await app.server.sendRegistry(registry);
  return app;
}

/** Opens the page, accepts the subscription and sends the full state of the operation. */
async function openFeed(summary: OperationSummary, steps: readonly OperationStep[]) {
  const app = await openPage();
  await app.server.acceptOperationSubscription(REF);
  await app.server.sendOperation(operationOf(INSTANCE, summary, steps));
  return app;
}

/** The value of the fact. */
function fact(term: string): string | null | undefined {
  return screen.getByText(term, { selector: "dt" }).nextElementSibling?.textContent;
}

/** Each step from the top: the indent of its depth, its kind, name, attempt and error, then its duration. */
function stepRows(): string[] {
  const steps = screen.getByRole("region", { name: "Steps" });
  return within(steps)
    .getAllByRole("listitem")
    .map((item) => {
      const row = item.firstElementChild;
      const nameCell = row?.firstElementChild?.firstElementChild;
      const label = [...(nameCell?.children ?? [])]
        .map((part) => part.textContent)
        .filter((text) => text !== "")
        .join(" ");
      const depth = Number((row as HTMLElement | null)?.style.getPropertyValue("--depth"));
      return `${"  ".repeat(depth)}${label} | ${nameCell?.nextElementSibling?.textContent ?? ""}`;
    });
}

/** The steps of `transfer` with a retry and an audit: the root, a middleware, two attempts of the handler. */
const RETRIED = [
  rootStep(SUCCEEDED),
  buildStep(1, { kind: "message_middleware", name: "retry_on_conflict", duration: 0.011 }),
  buildStep(2, {
    parent: 1,
    kind: "message_handler",
    name: "transfer",
    duration: 0.004,
    error: { type: "wallets.ConflictError", message: "The wallet changed" },
  }),
  buildStep(3, { parent: 2, kind: "event", name: "transfer_made", offset: 0.003, duration: 0 }),
  buildStep(4, { parent: 1, kind: "message_handler", name: "transfer", offset: 0.005, duration: 0.006 }),
];

describe("Operation", () => {
  describe("address", () => {
    it("of a number that is not one is not found, and the operation is not asked for", async () => {
      const { server } = await openPage({ path: `${instanceOperationsPath(ROLE, INSTANCE)}/abc` });

      expect(screen.getByRole("heading", { name: "Page not found" })).toBeInTheDocument();
      // Only the registry.
      expect(server.paramsOf("subscribe")).toHaveLength(1);
    });

    it("is reached from the number of a row of the list", async () => {
      const { server, user } = await openPage({ path: instanceOperationsPath(ROLE, INSTANCE) });
      await server.acceptOperationsSubscription(INSTANCE);
      await server.sendOperations(operationsOf(INSTANCE, [SUCCEEDED]));

      await user.click(screen.getByRole("link", { name: /^#42/ }));

      expect(screen.getByRole("heading", { name: "Operation #42" })).toBeInTheDocument();
      expect(server.operationSubscriptionCount(REF)).toBe(1);
    });
  });

  describe("heading", () => {
    it("names the number until the operation comes, then its kind and name", async () => {
      const { server } = await openPage();
      await server.acceptOperationSubscription(REF);
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Operation #42");

      await server.sendOperation(
        operationOf(INSTANCE, buildOperationSummary(42, { kind: "event_handler", name: "order_paid.notify" }), []),
      );

      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Event handler order_paid.notify");
    });

    it("leads back to the whole list of the operations of the instance", async () => {
      await openPage();

      const crumbs = screen.getByRole("navigation", { name: "Breadcrumbs" });
      expect(within(crumbs).getByRole("link", { name: INSTANCE })).toHaveAttribute(
        "href",
        instanceOperationsPath(ROLE, INSTANCE),
      );
      expect(screen.queryByRole("navigation", { name: "Instance views" })).not.toBeInTheDocument();
    });
  });

  describe("states", () => {
    it("connect first", () => {
      renderApp(PATH);

      expect(within(screen.getByRole("main")).getByText("Connecting…")).toBeInTheDocument();
    });

    it("load the operation until its first notification", async () => {
      const { server } = await openPage();
      expect(screen.getByText("Loading the operation…")).toBeInTheDocument();

      await server.acceptOperationSubscription(REF);
      await server.sendOperation(operationOf(INSTANCE, SUCCEEDED, [rootStep(SUCCEEDED)]));

      expect(screen.queryByText("Loading the operation…")).not.toBeInTheDocument();
    });
  });

  describe("facts", () => {
    it("show the status, the start, the duration, the message and the steps", async () => {
      await openFeed(buildOperationSummary(42, { status: "failed", steps: 1000, dropped_steps: 3 }), []);

      expect(fact("Status")).toBe("failed");
      expect(screen.getByText("failed")).toHaveClass("text-destructive");
      expect(fact("Started")).toBe("11 Dec 2026, 14:03:21.123");
      expect(fact("Duration")).toBe("12 ms");
      expect(fact("Message ID")).toBe("message-42");
      expect(fact("Steps")).toBe("1000 +3 dropped");
    });

    it("do not color a cancelled operation", async () => {
      await openFeed(buildOperationSummary(42, { status: "cancelled" }), []);

      expect(screen.getByText("cancelled")).not.toHaveClass("text-destructive");
    });

    it("count the steps of a running operation from each notification", async () => {
      const { server } = await openFeed(RUNNING, [rootStep(RUNNING)]);

      await server.sendOperation(
        operationOf(INSTANCE, { ...RUNNING, steps: 2 }, [buildStep(1, { duration: null })], { full: false }),
      );

      expect(fact("Steps")).toBe("2");
    });
  });

  describe("waterfall", () => {
    it("nests the steps under their parents with their kind, name, attempt and duration", async () => {
      await openFeed(SUCCEEDED, RETRIED);

      expect(stepRows()).toEqual([
        "command handler transfer | 12 ms",
        "  message middleware retry_on_conflict | 11 ms",
        "    message handler transfer attempt 1 wallets.ConflictError | 4 ms",
        "      event transfer_made | 0.0 ms",
        "    message handler transfer attempt 2 | 6 ms",
      ]);
    });

    it("divides the scale by round durations", async () => {
      await openFeed(SUCCEEDED, [rootStep(SUCCEEDED)]);

      for (const division of ["0", "5 ms", "10 ms"]) {
        expect(screen.getByText(division)).toBeInTheDocument();
      }
    });

    it("marks an event at its instant instead of a bar", async () => {
      await openFeed(SUCCEEDED, RETRIED);

      const marks = screen.getByRole("region", { name: "Steps" }).querySelectorAll<HTMLElement>("li span.absolute");
      const eventMark = [...marks].find((mark) => mark.classList.contains("rotate-45"));
      expect(eventMark?.style.left).toBe("25%");
      expect(eventMark?.style.width).toBe("");
    });

    it("collapses a step and keeps it collapsed over the notifications", async () => {
      const { server, user } = await openFeed(SUCCEEDED, RETRIED);

      await user.click(screen.getByRole("button", { name: "Steps of message middleware retry_on_conflict" }));
      expect(stepRows()).toEqual([
        "command handler transfer | 12 ms",
        "  message middleware retry_on_conflict | 11 ms",
      ]);
      expect(screen.getByRole("button", { name: "Steps of message middleware retry_on_conflict" })).toHaveAttribute(
        "aria-expanded",
        "false",
      );

      await server.sendOperation(
        operationOf(INSTANCE, SUCCEEDED, [buildStep(5, { parent: 1, kind: "message_handler", name: "transfer" })], {
          full: false,
        }),
      );
      expect(stepRows()).toHaveLength(2);

      await user.click(screen.getByRole("button", { name: "Steps of message middleware retry_on_conflict" }));
      expect(stepRows()).toHaveLength(6);
    });

    it("shows the type and the text of an error by its button", async () => {
      const { user } = await openFeed(SUCCEEDED, RETRIED);
      const error = screen.getByRole("button", { name: "wallets.ConflictError" });
      expect(error).toHaveClass("text-destructive");
      expect(screen.queryByText("wallets.ConflictError: The wallet changed")).not.toBeInTheDocument();

      await user.click(error);

      expect(error).toHaveAttribute("aria-expanded", "true");
      expect(screen.getByText("wallets.ConflictError: The wallet changed")).toBeInTheDocument();
    });

    it("mutes a cancellation", async () => {
      const cancelled = buildOperationSummary(42, {
        status: "cancelled",
        error_type: "asyncio.exceptions.CancelledError",
      });
      await openFeed(cancelled, [
        rootStep(cancelled, { error: { type: "asyncio.exceptions.CancelledError", message: "" } }),
      ]);

      expect(screen.getByRole("button", { name: "asyncio.exceptions.CancelledError" })).toHaveClass(
        "text-muted-foreground",
      );
    });

    it("tells how many steps were dropped", async () => {
      await openFeed(buildOperationSummary(42, { steps: 1000, dropped_steps: 3 }), [rootStep(SUCCEEDED)]);

      expect(screen.getByText("3 steps dropped")).toBeInTheDocument();
    });

    it("adds the steps of each notification", async () => {
      const { server } = await openFeed(RUNNING, [rootStep(RUNNING)]);

      await server.sendOperation(operationOf(INSTANCE, RUNNING, [buildStep(1, { name: "get_rate" })], { full: false }));

      expect(stepRows().at(-1)).toBe("  effect get_rate | 1 ms");
    });
  });

  describe("running operation", () => {
    it("grows the scale and the running steps by the clock of the browser each second", async () => {
      freezeClock(2.5);
      await openFeed(RUNNING, [rootStep(RUNNING), buildStep(1, { offset: 0.5, duration: null })]);
      expect(fact("Duration")).toBe("2.50 s");
      expect(stepRows()[1]).toBe("  effect step_1 | 2.00 s");

      act(() => {
        vi.advanceTimersByTime(1_000);
      });

      expect(fact("Duration")).toBe("3.50 s");
      expect(stepRows()[1]).toBe("  effect step_1 | 3.00 s");
    });

    it("does not end before its last known step when the clock of the browser is behind", async () => {
      freezeClock(-3);
      await openFeed(RUNNING, [rootStep(RUNNING), buildStep(1, { offset: 0.01, duration: 0.02 })]);

      expect(fact("Duration")).toBe("30 ms");
    });

    it("stops at its last known step once the instance is gone", async () => {
      freezeClock(2.5);
      const { server } = await openFeed(RUNNING, [
        rootStep(RUNNING),
        buildStep(1, { offset: 0.01, duration: 0.02 }),
        buildStep(2, { offset: 0.03, duration: null }),
      ]);

      await server.sendRegistry(GONE);

      expect(fact("Duration")).toBe("—");
      expect(stepRows()).toEqual(["command handler transfer | —", "  effect step_1 | 20 ms", "  effect step_2 | —"]);
    });
  });

  describe("status", () => {
    it("tells the instance is not connected and keeps the feed", async () => {
      const { server } = await openFeed(SUCCEEDED, [rootStep(SUCCEEDED)]);

      await server.sendRegistry(GONE);

      expect(screen.getByText("This instance is not connected.")).toBeInTheDocument();
      expect(stepRows()).toHaveLength(1);
    });

    it("tells the instance has reconnected and leads to its operations", async () => {
      const { server } = await openFeed(SUCCEEDED, [rootStep(SUCCEEDED)]);

      await server.sendRegistry(runningOn(RECONNECTED_AT));

      expect(
        screen.getByText(/The instance has reconnected since: this operation is no longer followed/),
      ).toBeVisible();
      expect(screen.getByRole("link", { name: "Show the operations of the instance" })).toHaveAttribute(
        "href",
        instanceOperationsPath(ROLE, INSTANCE),
      );
    });

    it("tells the instance no longer keeps the operation", async () => {
      const { server } = await openPage();

      await server.failOperationSubscription(REF, { code: OPERATION_NOT_FOUND, message: "Operation not found" });

      expect(screen.getByText("The instance no longer keeps operation 42: it keeps the last 200.")).toBeVisible();
      expect(screen.queryByText("Loading the operation…")).not.toBeInTheDocument();
    });

    it("tells the same without the connection in the address, and does not ask for the operation", async () => {
      const { server } = await openPage({ path: `${instanceOperationsPath(ROLE, INSTANCE)}/42` });

      expect(screen.getByText("The instance no longer keeps operation 42: it keeps the last 200.")).toBeVisible();
      expect(server.paramsOf("subscribe")).toHaveLength(1);
    });

    it("shows another error by its text", async () => {
      const { server } = await openPage();

      await server.failOperationSubscription(REF, { code: -32603, message: "The agent did not answer" });

      expect(screen.getByText("The agent did not answer")).toBeVisible();
    });

    it("tells the first problem only: the registry before the errors it causes", async () => {
      const { server } = await openPage({ registry: GONE });

      await server.failOperationSubscription(REF, { code: OPERATION_NOT_FOUND, message: "Operation not found" });

      expect(screen.getByText("This instance is not connected.")).toBeVisible();
      expect(screen.queryByText(/no longer keeps/)).not.toBeInTheDocument();
    });
  });

  describe("links", () => {
    const MANIFEST = buildManifest({ commands: [buildCommand("transfer")], guards: [buildGuard("current_user")] });
    const GUARDED = [
      rootStep(SUCCEEDED),
      buildStep(1, { kind: "guard", name: "current_user" }),
      buildStep(2, { kind: "message_handler", name: "transfer", offset: 0.001 }),
      buildStep(3, { parent: 2, kind: "transaction", name: "wallets.logic.record_transfer", offset: 0.002 }),
    ];

    it("lead the steps to the manifest of the instance, and a guard to its open entry of the catalog", async () => {
      const { server, user } = await openFeed(SUCCEEDED, GUARDED);
      await server.sendManifest(HASH, MANIFEST);
      const steps = within(screen.getByRole("region", { name: "Steps" }));

      expect(steps.getAllByRole("link", { name: "transfer" }).map((link) => link.getAttribute("href"))).toEqual([
        `/apps/wallets/1.4.0/web/commands/transfer?manifest=${HASH}`,
        `/apps/wallets/1.4.0/web/commands/transfer?manifest=${HASH}`,
      ]);
      expect(steps.queryByRole("link", { name: "wallets.logic.record_transfer" })).not.toBeInTheDocument();

      await user.click(steps.getByRole("link", { name: "current_user" }));

      // The anchor is the contract of the catalog: the link and the entry meet by it.
      expect(document.getElementById("guard-current_user")).toHaveAttribute("open");
    });

    it("leave the names text until the manifest loads", async () => {
      await openFeed(SUCCEEDED, GUARDED);

      expect(within(screen.getByRole("region", { name: "Steps" })).queryAllByRole("link")).toEqual([]);
      expect(stepRows()[1]).toBe("  guard current_user | 1 ms");
    });
  });

  describe("subscription", () => {
    it("ends when the page is left", async () => {
      const { server, user } = await openFeed(SUCCEEDED, [rootStep(SUCCEEDED)]);

      await user.click(screen.getByRole("link", { name: INSTANCE }));

      expect(server.paramsOf("unsubscribe")).toContainEqual(operationTopic(REF));
    });

    it("starts again on a new connection while the operation runs", async () => {
      const { server } = await openFeed(RUNNING, [rootStep(RUNNING)]);
      server.dropConnection();

      act(() => {
        window.dispatchEvent(new Event("online"));
      });
      server.acceptConnection();
      await server.acceptOperationSubscription(REF);
      await server.sendOperation(operationOf(INSTANCE, SUCCEEDED, [rootStep(SUCCEEDED)]));

      expect(fact("Status")).toBe("succeeded");
    });

    it("does not start again on a new connection once the operation finished", async () => {
      const { server } = await openFeed(SUCCEEDED, [rootStep(SUCCEEDED)]);
      server.dropConnection();

      act(() => {
        window.dispatchEvent(new Event("online"));
      });
      server.acceptConnection();

      expect(server.operationSubscriptionCount(REF)).toBe(0);
      expect(stepRows()).toHaveLength(1);
    });

    it("is not asked for again after an error until the next connection", async () => {
      const { server } = await openPage();
      await server.failOperationSubscription(REF, { code: -32603, message: "The agent did not answer" });
      expect(server.operationSubscriptionCount(REF)).toBe(1);

      server.dropConnection();
      act(() => {
        window.dispatchEvent(new Event("online"));
      });
      server.acceptConnection();
      await server.acceptOperationSubscription(REF);

      expect(server.operationSubscriptionCount(REF)).toBe(1);
      expect(screen.queryByText("The agent did not answer")).not.toBeInTheDocument();
    });
  });
});
