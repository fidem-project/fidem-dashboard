import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeAll, describe, expect, it } from "vitest";

import { manifestSearch } from "@/config/paths";
import { buildManifest, buildQuery } from "@/testing/build-manifest";
import { WEB_PATH } from "@/testing/build-registry";
import { SHOP_MANIFEST } from "@/testing/fixtures/shop-manifest";
import { mockReactFlow } from "@/testing/mock-react-flow";
import { openRolePage } from "@/testing/render-app";

const HASH = "4b7e19c2d0a35f86e1c7";
const MANIFEST_QUERY = manifestSearch(HASH);

// The nodes are clicked with fireEvent: user-event leaves the window out of a mouse event, and the pan of React Flow
// reads it on `mousedown`. React Flow picks a node and follows a link on `click`.

beforeAll(() => {
  mockReactFlow();
});

/** Opens the page by a direct link with the manifest picked in the address and waits for the laid out graph. */
async function openGraph() {
  const app = await openRolePage("/graph", HASH, SHOP_MANIFEST);
  const graph = await screen.findByRole("region", { name: "Execution graph" });
  await waitFor(() => {
    expect(graph).toHaveAttribute("aria-busy", "false");
  });
  return { ...app, graph };
}

/** The link that names the node, its label is unique in the graph. */
function nodeLink(graph: HTMLElement, label: string): HTMLElement {
  return within(graph).getByRole("link", { name: label });
}

function isDimmed(graph: HTMLElement, label: string): boolean {
  return nodeLink(graph, label).closest("[data-dimmed]")?.getAttribute("data-dimmed") === "true";
}

/** The node around its link: a click on it, outside the link, picks the node. */
function nodeOf(graph: HTMLElement, label: string): HTMLElement {
  const node = nodeLink(graph, label).closest<HTMLElement>(".react-flow__node");
  if (node === null) {
    throw new Error(`The link ${label} is not in a node`);
  }
  return node;
}

/** The empty field under the nodes, it has no role of its own. */
function pane(graph: HTMLElement): HTMLElement {
  const field = graph.querySelector<HTMLElement>(".react-flow__pane");
  if (field === null) {
    throw new Error("The graph has no pane");
  }
  return field;
}

describe("Execution graph", () => {
  it("shows the commands, the events and the handlers of the manifest, none of them dimmed", async () => {
    const { graph } = await openGraph();

    for (const label of ["place_order", "add_product", "order_placed", "order_placed.reserve_stock", "out_of_stock"]) {
      expect(isDimmed(graph, label)).toBe(false);
    }
    expect(within(graph).queryByRole("link", { name: "list_products" })).not.toBeInTheDocument();
    // Every link of the manifest: 3 commands to their events, 6 events to their handlers, 3 handlers to theirs.
    expect(graph.querySelectorAll(".react-flow__edge")).toHaveLength(12);
  });

  it("marks the staged commands and handlers", async () => {
    const { graph } = await openGraph();

    expect(within(nodeOf(graph, "pay_order")).getByText("staged")).toBeInTheDocument();
    expect(within(nodeOf(graph, "order_placed.confirm_order")).getByText("staged")).toBeInTheDocument();
    expect(within(nodeOf(graph, "place_order")).queryByText("staged")).not.toBeInTheDocument();
  });

  it("dims what the picked command does not lead to, and a second click unpicks it", async () => {
    const { graph } = await openGraph();

    fireEvent.click(nodeOf(graph, "cancel_order"));

    expect(isDimmed(graph, "cancel_order")).toBe(false);
    expect(isDimmed(graph, "order_cancelled")).toBe(false);
    expect(isDimmed(graph, "order_cancelled.notify_cancellation")).toBe(false);
    expect(isDimmed(graph, "place_order")).toBe(true);
    expect(isDimmed(graph, "order_placed")).toBe(true);

    fireEvent.click(nodeOf(graph, "cancel_order"));

    expect(isDimmed(graph, "place_order")).toBe(false);
  });

  it("keeps a picked command when an event is clicked and moves the pick to another command", async () => {
    const { graph } = await openGraph();

    fireEvent.click(nodeOf(graph, "cancel_order"));
    fireEvent.click(nodeOf(graph, "order_paid"));

    expect(isDimmed(graph, "order_paid")).toBe(true);

    fireEvent.click(nodeOf(graph, "pay_order"));

    expect(isDimmed(graph, "order_paid")).toBe(false);
    expect(isDimmed(graph, "order_shipped.notify_shipment")).toBe(false);
    expect(isDimmed(graph, "cancel_order")).toBe(true);
  });

  it("picks a command with Enter and drops the pick with Escape", async () => {
    const { user, graph } = await openGraph();

    nodeOf(graph, "pay_order").focus();
    await user.keyboard("{Enter}");

    expect(isDimmed(graph, "order_shipped")).toBe(false);
    expect(isDimmed(graph, "place_order")).toBe(true);

    await user.keyboard("{Escape}");

    expect(isDimmed(graph, "place_order")).toBe(false);
  });

  it("drops the pick on a click on the empty field", async () => {
    const { graph } = await openGraph();

    fireEvent.click(nodeOf(graph, "pay_order"));

    expect(isDimmed(graph, "place_order")).toBe(true);

    fireEvent.click(pane(graph));

    expect(isDimmed(graph, "place_order")).toBe(false);
  });

  it("links the nodes to their pages on the same manifest, a handler to its place on its event", async () => {
    const { graph } = await openGraph();

    expect(nodeLink(graph, "place_order")).toHaveAttribute("href", `${WEB_PATH}/commands/place_order${MANIFEST_QUERY}`);
    expect(nodeLink(graph, "order_paid")).toHaveAttribute("href", `${WEB_PATH}/events/order_paid${MANIFEST_QUERY}`);
    expect(nodeLink(graph, "order_paid.ship_order")).toHaveAttribute(
      "href",
      `${WEB_PATH}/events/order_paid${MANIFEST_QUERY}#handler-ship_order`,
    );
  });

  it("follows the link of a node to its page", async () => {
    const { graph } = await openGraph();

    fireEvent.click(nodeLink(graph, "place_order"));

    expect(await screen.findByRole("heading", { name: /Command/ })).toHaveTextContent("place_order");
  });

  it("tells that the manifest has nothing to show", async () => {
    await openRolePage("/graph", HASH, buildManifest({ queries: [buildQuery("balance")] }));

    expect(await screen.findByText("The manifest declares no commands or events.")).toBeInTheDocument();
  });
});

describe("Role views", () => {
  it("switch between the catalog and the graph on the same manifest", async () => {
    const { user } = await openRolePage("", HASH, SHOP_MANIFEST);
    const views = screen.getByRole("navigation", { name: "Role views" });

    expect(within(views).getByRole("link", { name: "Catalog" })).toHaveAttribute("aria-current", "page");

    await user.click(within(views).getByRole("link", { name: "Execution graph" }));

    expect(await screen.findByRole("region", { name: "Execution graph" })).toBeInTheDocument();
    expect(within(views).getByRole("link", { name: "Execution graph" })).toHaveAttribute("aria-current", "page");
    expect(within(views).getByRole("link", { name: "Catalog" })).toHaveAttribute(
      "href",
      `${WEB_PATH}${MANIFEST_QUERY}`,
    );
  });
});
