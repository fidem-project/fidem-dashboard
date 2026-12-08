import { describe, expect, it } from "vitest";

import { pathsThrough, reachableFrom } from "@/components/graph/walk";
import { buildExecutionGraph } from "@/features/execution-graph/utils/execution-graph";
import { buildCommand, buildEvent, buildEventHandler, buildManifest } from "@/testing/build-manifest";
import { SHOP_MANIFEST } from "@/testing/fixtures/shop-manifest";

describe("buildExecutionGraph", () => {
  it("leads from commands to events, from events to their handlers and from handlers to events", () => {
    const graph = buildExecutionGraph(SHOP_MANIFEST);

    expect(graph.links).toEqual(
      expect.arrayContaining([
        { source: "command:place_order", target: "event:order_placed" },
        { source: "event:order_placed", target: "handler:order_placed.reserve_stock" },
        { source: "handler:order_placed.reserve_stock", target: "event:out_of_stock" },
      ]),
    );
  });

  it("has every command, including those that publish nothing, and a node for each handler of each event", () => {
    const graph = buildExecutionGraph(SHOP_MANIFEST);

    expect(graph.nodes).toEqual(
      expect.arrayContaining([
        { kind: "command", id: "command:add_product", name: "add_product", staged: false },
        { kind: "command", id: "command:pay_order", name: "pay_order", staged: true },
        { kind: "event", id: "event:order_paid", name: "order_paid" },
        {
          kind: "handler",
          id: "handler:order_placed.confirm_order",
          event: "order_placed",
          name: "confirm_order",
          staged: true,
        },
      ]),
    );
    expect(graph.links.filter((link) => link.source === "command:add_product")).toEqual([]);
  });

  it("leaves out queries", () => {
    const graph = buildExecutionGraph(SHOP_MANIFEST);

    expect(graph.nodes.map((node) => node.id)).not.toContain("command:list_products");
    expect(graph.nodes.filter((node) => node.kind === "command")).toHaveLength(SHOP_MANIFEST.commands.length);
  });
});

describe("reachableFrom", () => {
  it("is the subgraph of the command: its events, their handlers and what they publish", () => {
    const graph = buildExecutionGraph(SHOP_MANIFEST);

    expect(reachableFrom(graph, "command:cancel_order")).toEqual(
      new Set(["command:cancel_order", "event:order_cancelled", "handler:order_cancelled.notify_cancellation"]),
    );
  });

  it("follows the handlers that publish events down the chain", () => {
    const graph = buildExecutionGraph(SHOP_MANIFEST);

    const subgraph = reachableFrom(graph, "command:place_order");

    expect(subgraph).toContain("handler:out_of_stock.cancel_unavailable_order");
    expect(subgraph).toContain("handler:order_cancelled.notify_cancellation");
    expect(subgraph).not.toContain("event:order_paid");
  });

  it("walks a cycle of events once and reaches every node of it", () => {
    const manifest = buildManifest({
      commands: [buildCommand("start", { events: ["ping"] })],
      events: [
        buildEvent("ping", { handlers: [buildEventHandler("answer", { events: ["pong"] })] }),
        buildEvent("pong", { handlers: [buildEventHandler("answer", { events: ["ping"] })] }),
      ],
    });
    const graph = buildExecutionGraph(manifest);

    expect(reachableFrom(graph, "command:start")).toEqual(
      new Set(["command:start", "event:ping", "handler:ping.answer", "event:pong", "handler:pong.answer"]),
    );
  });
});

describe("pathsThrough", () => {
  it("is the command and what it leads to, as nothing leads to a command", () => {
    const graph = pathsThrough(buildExecutionGraph(SHOP_MANIFEST), "command:cancel_order");

    expect(graph.nodes.map((node) => node.id)).toEqual([
      "command:cancel_order",
      "event:order_cancelled",
      "handler:order_cancelled.notify_cancellation",
    ]);
    expect(graph.links).toEqual([
      { source: "command:cancel_order", target: "event:order_cancelled" },
      { source: "event:order_cancelled", target: "handler:order_cancelled.notify_cancellation" },
    ]);
  });

  it("leads to the event from the commands that start it and on from the event through its handlers", () => {
    const ids = pathsThrough(buildExecutionGraph(SHOP_MANIFEST), "event:order_paid").nodes.map((node) => node.id);

    expect(ids).toEqual(
      expect.arrayContaining([
        "command:pay_order",
        "event:order_paid",
        "handler:order_paid.ship_order",
        "event:order_shipped",
        "handler:order_shipped.notify_shipment",
      ]),
    );
    expect(ids).toHaveLength(5);
  });

  it("follows the handlers that publish the event back to the commands", () => {
    const ids = pathsThrough(buildExecutionGraph(SHOP_MANIFEST), "event:out_of_stock").nodes.map((node) => node.id);

    expect(ids).toEqual(
      expect.arrayContaining(["command:place_order", "event:order_placed", "handler:order_placed.reserve_stock"]),
    );
    expect(ids).not.toContain("handler:order_placed.confirm_order");
  });

  it("is the node alone when nothing leads to it and it leads nowhere", () => {
    const graph = pathsThrough(buildExecutionGraph(SHOP_MANIFEST), "command:add_product");

    expect(graph).toEqual({
      nodes: [{ kind: "command", id: "command:add_product", name: "add_product", staged: false }],
      links: [],
    });
  });

  it("walks a cycle of events once in both directions", () => {
    const manifest = buildManifest({
      commands: [buildCommand("start", { events: ["ping"] })],
      events: [
        buildEvent("ping", { handlers: [buildEventHandler("answer", { events: ["pong"] })] }),
        buildEvent("pong", { handlers: [buildEventHandler("answer", { events: ["ping"] })] }),
      ],
    });

    const graph = pathsThrough(buildExecutionGraph(manifest), "event:pong");

    expect(graph.nodes).toHaveLength(5);
    expect(graph.links).toHaveLength(5);
  });
});
