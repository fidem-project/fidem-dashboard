import { describe, expect, it } from "vitest";

import type { Link } from "@/components/graph/graph";
import { buildHandlerGraph, HANDLER_NODE_ID } from "@/features/declaration/utils/handler-graph";
import { buildEvent, buildEventHandler, buildFunction, buildGuard, buildManifest } from "@/testing/build-manifest";
import { getByName } from "@/testing/by-name";
import { SHOP_MANIFEST } from "@/testing/fixtures/shop-manifest";

function shopCommand(name: string) {
  return getByName(SHOP_MANIFEST.commands, name);
}

function solid(links: readonly Link[]): readonly Link[] {
  return links.filter((link) => link.dashed !== true);
}

function dashed(links: readonly Link[]): readonly Link[] {
  return links.filter((link) => link.dashed === true);
}

describe("buildHandlerGraph", () => {
  it("leads the values from the input through the guards to the handler", () => {
    const { links } = buildHandlerGraph(shopCommand("add_product"), "add_product", SHOP_MANIFEST);

    expect(solid(links)).toEqual([
      { source: "input:api_key", target: "guard:current_customer" },
      { source: "guard:current_customer", target: "guard:staff_member" },
      { source: "guard:staff_member", target: HANDLER_NODE_ID },
      { source: "dependency:message", target: HANDLER_NODE_ID },
    ]);
  });

  it("runs the guards, then the middlewares, then the handler, dashed where no value links them", () => {
    const { links } = buildHandlerGraph(shopCommand("add_product"), "add_product", SHOP_MANIFEST);

    expect(dashed(links)).toEqual([
      { source: "guard:staff_member", target: "middleware:retry_on_conflict", dashed: true },
      { source: "middleware:retry_on_conflict", target: HANDLER_NODE_ID, dashed: true },
    ]);
  });

  it("gives the middlewares the values they get and keeps those without arguments in the order", () => {
    const graph = buildHandlerGraph(shopCommand("place_order"), "place_order", SHOP_MANIFEST);

    expect(solid(graph.links)).toEqual(
      expect.arrayContaining([
        { source: "guard:current_customer", target: "middleware:place_order.audit" },
        { source: "dependency:message_id", target: "middleware:place_order.audit" },
      ]),
    );
    expect(dashed(graph.links)).toEqual([
      { source: "guard:current_customer", target: "middleware:retry_on_conflict", dashed: true },
      { source: "middleware:retry_on_conflict", target: "middleware:place_order.audit", dashed: true },
      { source: "middleware:place_order.audit", target: HANDLER_NODE_ID, dashed: true },
    ]);
  });

  it("has a builtin only when something gets it, with its entry from the manifest", () => {
    const query = getByName(SHOP_MANIFEST.queries, "list_products");

    const graph = buildHandlerGraph(query, "list_products", SHOP_MANIFEST);

    expect(graph.nodes.filter((node) => node.kind === "dependency")).toEqual([
      { kind: "dependency", id: "dependency:message", dependency: getByName(SHOP_MANIFEST.dependencies, "message") },
    ]);
  });

  it("has the guards of an event handler", () => {
    const handler = buildEventHandler("record", {
      guards: ["system_user"],
      handler: buildFunction("wallets.record", { arguments: [{ parameter: "user", dependency: "system_user" }] }),
    });
    const manifest = buildManifest({
      events: [buildEvent("archived", { handlers: [handler] })],
      guards: [buildGuard("system_user")],
    });

    const graph = buildHandlerGraph(handler, "archived.record", manifest);

    expect(graph.links).toEqual([{ source: "guard:system_user", target: HANDLER_NODE_ID }]);
    expect(graph.nodes).toContainEqual({ kind: "handler", id: HANDLER_NODE_ID, label: "archived.record" });
  });
});
