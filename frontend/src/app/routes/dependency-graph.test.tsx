import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { manifestSearch } from "@/config/paths";
import { buildManifest, buildQuery } from "@/testing/build-manifest";
import { WEB_PATH } from "@/testing/build-registry";
import { SHOP_MANIFEST } from "@/testing/fixtures/shop-manifest";
import { findLaidOutGraph, graphLinks, graphNode, isDimmed, nodeLabels } from "@/testing/graph";
import { openRolePage } from "@/testing/render-app";

const HASH = "2a9c71e04b6d3f58c0e1";
const MANIFEST_QUERY = manifestSearch(HASH);

async function openGraph() {
  await openRolePage("/di", HASH, SHOP_MANIFEST);
  return await findLaidOutGraph("DI graph");
}

describe("DI graph", () => {
  it("shows every effect and every dependency, with the lifetime of each dependency", async () => {
    const graph = await openGraph();

    expect(nodeLabels(graph)).toHaveLength(SHOP_MANIFEST.effects.length + SHOP_MANIFEST.dependencies.length);
    expect(graphNode(graph, "unit_of_work")).toHaveTextContent("dependency · transaction");
    expect(graphNode(graph, "charge_card")).toHaveTextContent("effect");
  });

  it("names to screen readers the arrows from the dependencies to those that get them", async () => {
    const graph = await openGraph();

    expect(graphLinks(graph)).toEqual(
      expect.arrayContaining(["payment_session → charge_card", "store → unit_of_work"]),
    );
  });

  it("marks the builtin dependencies", async () => {
    const graph = await openGraph();

    expect(within(graphNode(graph, "transaction_context")).getByText("built-in")).toBeInTheDocument();
    expect(within(graphNode(graph, "unit_of_work")).queryByText("built-in")).not.toBeInTheDocument();
  });

  it("links an effect to its page and a dependency to its entry in the catalog", async () => {
    const graph = await openGraph();

    expect(within(graph).getByRole("link", { name: "charge_card" })).toHaveAttribute(
      "href",
      `${WEB_PATH}/effects/charge_card${MANIFEST_QUERY}`,
    );
    expect(within(graph).getByRole("link", { name: "unit_of_work" })).toHaveAttribute(
      "href",
      `${WEB_PATH}${MANIFEST_QUERY}#dependency-unit_of_work`,
    );
  });

  it("keeps what a picked dependency needs and what needs it, and dims the rest", async () => {
    const graph = await openGraph();

    fireEvent.click(graphNode(graph, "unit_of_work"));

    expect(isDimmed(graph, "store")).toBe(false);
    expect(isDimmed(graph, "reserve_stock")).toBe(false);
    expect(isDimmed(graph, "get_order")).toBe(true);
    expect(isDimmed(graph, "payment_session")).toBe(true);

    fireEvent.click(graphNode(graph, "unit_of_work"));

    expect(isDimmed(graph, "get_order")).toBe(false);
  });

  it("keeps what a picked effect needs", async () => {
    const graph = await openGraph();

    fireEvent.click(graphNode(graph, "charge_card"));

    expect(isDimmed(graph, "payment_session")).toBe(false);
    expect(isDimmed(graph, "examples.shop.infrastructure.Settings")).toBe(false);
    expect(isDimmed(graph, "store")).toBe(true);
  });

  it("tells that the manifest has nothing to show", async () => {
    await openRolePage("/di", HASH, buildManifest({ queries: [buildQuery("balance")] }));

    expect(await screen.findByText("The manifest declares no effects or dependencies.")).toBeInTheDocument();
  });

  it("opens from its tab on the same manifest", async () => {
    const { user } = await openRolePage("", HASH, SHOP_MANIFEST);
    const views = screen.getByRole("navigation", { name: "Role views" });

    await user.click(within(views).getByRole("link", { name: "DI graph" }));

    expect(await screen.findByRole("region", { name: "DI graph" })).toBeInTheDocument();
    expect(within(views).getByRole("link", { name: "DI graph" })).toHaveAttribute("aria-current", "page");
  });
});
