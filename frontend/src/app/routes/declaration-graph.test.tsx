import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { manifestSearch } from "@/config/paths";
import type { Manifest } from "@/protocol.gen";
import {
  buildEffect,
  buildEvent,
  buildEventHandler,
  buildFunction,
  buildGuard,
  buildManifest,
} from "@/testing/build-manifest";
import { WEB_PATH } from "@/testing/build-registry";
import { SHOP_MANIFEST } from "@/testing/fixtures/shop-manifest";
import { findLaidOutGraph, graphLinks, graphNode, nodeLabels } from "@/testing/graph";
import { openRolePage } from "@/testing/render-app";

const HASH = "6d1f08b3c9e2a4705b8c";
const MANIFEST_QUERY = manifestSearch(HASH);

/** Opens the page of the declaration by a direct link and waits for its laid out graph. */
async function openGraphOf(page: string, label: string, manifest: Manifest = SHOP_MANIFEST) {
  await openRolePage(page, HASH, manifest);
  return await findLaidOutGraph(label);
}

describe("Execution graph of a command", () => {
  it("shows the command and what follows from it, and nothing else", async () => {
    const graph = await openGraphOf("/commands/pay_order", "Execution graph of the command pay_order");

    expect(nodeLabels(graph).toSorted()).toEqual([
      "order_paid",
      "order_paid.ship_order",
      "order_shipped",
      "order_shipped.notify_shipment",
      "pay_order",
    ]);
    expect(graph.querySelectorAll(".react-flow__edge")).toHaveLength(4);
  });

  it("marks the node of the page as the current page", async () => {
    const graph = await openGraphOf("/commands/pay_order", "Execution graph of the command pay_order");

    expect(within(graph).getByRole("link", { name: "pay_order" })).toHaveAttribute("aria-current", "page");
    expect(within(graph).getByRole("link", { name: "order_paid" })).not.toHaveAttribute("aria-current");
  });

  it("links the nodes to their pages on the same manifest", async () => {
    const graph = await openGraphOf("/commands/pay_order", "Execution graph of the command pay_order");

    expect(within(graph).getByRole("link", { name: "order_paid.ship_order" })).toHaveAttribute(
      "href",
      `${WEB_PATH}/events/order_paid${MANIFEST_QUERY}#handler-ship_order`,
    );
  });

  it("shows a command that publishes nothing alone", async () => {
    const graph = await openGraphOf("/commands/add_product", "Execution graph of the command add_product");

    expect(nodeLabels(graph)).toEqual(["add_product"]);
  });

  it("does not pick a node on a click", async () => {
    const graph = await openGraphOf("/commands/pay_order", "Execution graph of the command pay_order");
    const node = graphNode(graph, "order_paid");

    fireEvent.click(node);

    expect(node).not.toHaveClass("selected");
    expect(graph.querySelector("[data-dimmed='true']")).toBeNull();
  });
});

describe("Execution graph of an event", () => {
  it("shows the commands that lead to the event and what follows from it", async () => {
    const graph = await openGraphOf("/events/order_paid", "Execution graph of the event order_paid");

    expect(nodeLabels(graph)).toEqual(
      expect.arrayContaining(["pay_order", "order_paid", "order_shipped.notify_shipment"]),
    );
    expect(nodeLabels(graph)).not.toContain("place_order");
    expect(within(graph).getByRole("link", { name: "order_paid" })).toHaveAttribute("aria-current", "page");
  });

  it("shows an event that nothing publishes and nothing handles alone", async () => {
    const graph = await openGraphOf(
      "/events/archived",
      "Execution graph of the event archived",
      buildManifest({ events: [buildEvent("archived")] }),
    );

    expect(nodeLabels(graph)).toEqual(["archived"]);
  });
});

describe("Page of a query", () => {
  it("has no execution graph, as a query publishes nothing", async () => {
    await openRolePage("/queries/list_products", HASH, SHOP_MANIFEST);

    expect(await screen.findByRole("heading", { name: /Query/ })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Execution graph" })).not.toBeInTheDocument();
  });
});

describe("Handler graph of a command", () => {
  it("leads from the input through the guards to the handler, and dashed through the middlewares", async () => {
    const graph = await openGraphOf("/commands/add_product", "Handler graph of add_product");

    expect(nodeLabels(graph).toSorted()).toEqual([
      "add_product",
      "api_key",
      "current_customer",
      "message",
      "retry_on_conflict",
      "staff_member",
    ]);
    expect(graphLinks(graph).toSorted()).toEqual([
      "add_product runs after retry_on_conflict",
      "api_key → current_customer",
      "current_customer → staff_member",
      "message → add_product",
      "retry_on_conflict runs after staff_member",
      "staff_member → add_product",
    ]);
  });

  it("tells the solid arrows from the dashed ones", async () => {
    await openGraphOf("/commands/add_product", "Handler graph of add_product");

    expect(screen.getByText("Solid arrows pass values, dashed ones show what runs next.")).toBeInTheDocument();
  });

  it("links the guards, the inputs and the middlewares to the catalog, and not the builtins and the handler", async () => {
    const graph = await openGraphOf("/commands/place_order", "Handler graph of place_order");

    expect(within(graph).getByRole("link", { name: "place_order.audit" })).toHaveAttribute(
      "href",
      `${WEB_PATH}${MANIFEST_QUERY}#message-middleware-place_order.audit`,
    );
    expect(within(graph).getByRole("link", { name: "api_key" })).toHaveAttribute(
      "href",
      `${WEB_PATH}${MANIFEST_QUERY}#input-api_key`,
    );
    expect(graphNode(graph, "message_id")).toHaveTextContent("dependency · messagemessage_idbuilt-in");
    expect(within(graphNode(graph, "message_id")).queryByRole("link")).not.toBeInTheDocument();
    expect(within(graphNode(graph, "place_order")).queryByRole("link")).not.toBeInTheDocument();
    expect(graphLinks(graph)).toEqual(
      expect.arrayContaining(["current_customer → place_order.audit", "message_id → place_order.audit"]),
    );
  });
});

describe("Handler graph of a query", () => {
  it("shows the handler and what it gets", async () => {
    const graph = await openGraphOf("/queries/list_products", "Handler graph of list_products");

    expect(nodeLabels(graph)).toContain("list_products");
  });
});

describe("Handler graph of an event handler", () => {
  it("is on its handler, with its guards", async () => {
    const graph = await openGraphOf(
      "/events/archived",
      "Handler graph of archived.record",
      buildManifest({
        events: [
          buildEvent("archived", {
            handlers: [
              buildEventHandler("record", {
                guards: ["system_user"],
                handler: buildFunction("wallets.record", {
                  arguments: [{ parameter: "user", dependency: "system_user" }],
                }),
              }),
            ],
          }),
        ],
        guards: [buildGuard("system_user")],
      }),
    );

    expect(
      within(screen.getByRole("region", { name: "record" })).getByRole("region", {
        name: "Handler graph of archived.record",
      }),
    ).toBe(graph);
    expect(graphLinks(graph)).toEqual(["system_user → archived.record"]);
  });
});

describe("Handler graph of an effect", () => {
  it("shows the dependencies the effect gets through the factories and its middlewares dashed", async () => {
    const graph = await openGraphOf("/effects/charge_card", "Handler graph of the effect charge_card");

    expect(nodeLabels(graph).toSorted()).toEqual([
      "charge_card",
      "effect",
      "effect_id",
      "examples.shop.infrastructure.Settings",
      "log_slow_effects",
      "payment_session",
    ]);
    expect(graphLinks(graph)).toContain("charge_card runs after log_slow_effects");
    expect(within(graphNode(graph, "charge_card")).queryByRole("link")).not.toBeInTheDocument();
    expect(within(graph).getByRole("link", { name: "payment_session" })).toHaveAttribute(
      "href",
      `${WEB_PATH}${MANIFEST_QUERY}#dependency-payment_session`,
    );
  });

  it("shows an effect that gets nothing alone", async () => {
    const graph = await openGraphOf(
      "/effects/tick",
      "Handler graph of the effect tick",
      buildManifest({ effects: [buildEffect("tick")] }),
    );

    expect(nodeLabels(graph)).toEqual(["tick"]);
  });
});
