import { describe, expect, it } from "vitest";

import { nodesThrough } from "@/components/graph/walk";
import { buildDependencyGraph, buildEffectGraph } from "@/features/dependency-graph/utils/dependency-graph";
import { getByName } from "@/testing/by-name";
import { SHOP_MANIFEST } from "@/testing/fixtures/shop-manifest";

function shopEffect(name: string) {
  return getByName(SHOP_MANIFEST.effects, name);
}

describe("buildDependencyGraph", () => {
  it("has every effect and every dependency, those nobody gets as well", () => {
    const ids = buildDependencyGraph(SHOP_MANIFEST).nodes.map((node) => node.id);

    expect(ids).toHaveLength(SHOP_MANIFEST.effects.length + SHOP_MANIFEST.dependencies.length);
    expect(ids).toEqual(expect.arrayContaining(["effect:fidem.now", "dependency:transaction_context"]));
  });

  it("leads from a dependency to the effects and the factories that get it", () => {
    const { links } = buildDependencyGraph(SHOP_MANIFEST);

    expect(links).toEqual(
      expect.arrayContaining([
        { source: "dependency:payment_session", target: "effect:charge_card" },
        { source: "dependency:examples.shop.infrastructure.Settings", target: "dependency:payment_session" },
        { source: "dependency:store", target: "dependency:unit_of_work" },
      ]),
    );
    expect(links.filter((link) => link.target === "effect:fidem.now")).toEqual([]);
  });

  it("shows through a dependency what it needs and every effect that needs it", () => {
    const graph = buildDependencyGraph(SHOP_MANIFEST);

    const ids = nodesThrough(graph, "dependency:unit_of_work");

    expect(ids).toContain("dependency:store");
    for (const effect of ["create_order", "release_stock", "reserve_stock", "save_product", "set_order_status"]) {
      expect(ids).toContain(`effect:${effect}`);
    }
    expect(ids).not.toContain("effect:get_order");
  });
});

describe("buildEffectGraph", () => {
  it("has the dependencies the effect gets through the factories and no other", () => {
    const ids = buildEffectGraph(SHOP_MANIFEST, shopEffect("charge_card")).nodes.map((node) => node.id);

    expect(ids.toSorted()).toEqual([
      "dependency:effect",
      "dependency:effect_id",
      "dependency:examples.shop.infrastructure.Settings",
      "dependency:payment_session",
      "effect:charge_card",
      "middleware:log_slow_effects",
    ]);
  });

  it("links the middlewares to the effect dashed, in the order they run", () => {
    const { links } = buildEffectGraph(SHOP_MANIFEST, shopEffect("charge_card"));

    expect(links.filter((link) => link.dashed === true)).toEqual([
      { source: "middleware:log_slow_effects", target: "effect:charge_card", dashed: true },
    ]);
  });

  it("is the effect and its middlewares when it gets nothing", () => {
    const graph = buildEffectGraph(SHOP_MANIFEST, shopEffect("fidem.now"));

    expect(graph.nodes.map((node) => node.id)).toEqual(["middleware:log_slow_effects", "effect:fidem.now"]);
  });
});
