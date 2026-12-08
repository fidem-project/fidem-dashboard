import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { manifestSearch } from "@/config/paths";
import type { Manifest } from "@/protocol.gen";
import { buildEvent, buildManifest } from "@/testing/build-manifest";
import { WEB_PATH } from "@/testing/build-registry";
import { SHOP_MANIFEST } from "@/testing/fixtures/shop-manifest";
import { findLaidOutGraph, graphNode } from "@/testing/graph";
import { openRolePage } from "@/testing/render-app";

const HASH = "6d1f08b3c9e2a4705b8c";
const MANIFEST_QUERY = manifestSearch(HASH);

/** Opens the page of the declaration by a direct link and waits for its laid out graph. */
async function openGraphOf(page: string, label: string, manifest: Manifest = SHOP_MANIFEST) {
  await openRolePage(page, HASH, manifest);
  return await findLaidOutGraph(label);
}

/** The labels of the nodes, read from their links: the canvas has a link of its own, to React Flow. */
function nodeLabels(graph: HTMLElement): string[] {
  return [...graph.querySelectorAll<HTMLElement>(".react-flow__node")].map(
    (node) => within(node).getByRole("link").textContent,
  );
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
