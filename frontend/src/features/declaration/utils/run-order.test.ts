import { describe, expect, it } from "vitest";

import type { ManifestLinks } from "@/entities/manifest/hooks/manifest-links";
import { effectRunOrder, messageRunOrder } from "@/features/declaration/utils/run-order";
import type { Argument } from "@/protocol.gen";
import {
  buildDependency,
  buildEffect,
  buildEventHandler,
  buildFunction,
  buildManifest,
} from "@/testing/build-manifest";
import { getByName } from "@/testing/by-name";
import { SHOP_MANIFEST } from "@/testing/fixtures/shop-manifest";

const LINKS: ManifestLinks = { role: { app: "shop", version: "1.0", role: "web" }, search: "" };

function shopEffectOrder(name: string): string[] {
  return effectRunOrder(getByName(SHOP_MANIFEST.effects, name), SHOP_MANIFEST, LINKS).map((step) => step.id);
}

/** A function that gets the dependencies with the names, each by the parameter of its name. */
function getting(path: string, ...names: string[]) {
  const args: Argument[] = names.map((name) => ({ parameter: name, dependency: name }));
  return buildFunction(path, { arguments: args });
}

describe("messageRunOrder", () => {
  it("runs the inputs, the guards, the middlewares from the outer one, then the handler", () => {
    const command = getByName(SHOP_MANIFEST.commands, "add_product");

    const steps = messageRunOrder(command, "add_product", LINKS);

    expect(steps.map((step) => step.id)).toEqual([
      "input:api_key",
      "guard:current_customer",
      "guard:staff_member",
      "message-middleware:retry_on_conflict",
      "handler",
    ]);
    expect(steps.at(-1)).toEqual({ id: "handler", kind: "handler", tone: "violet", label: "add_product" });
  });

  it("starts an event handler, which has no inputs, with its guards", () => {
    const handler = buildEventHandler("record", { guards: ["system_user"], middlewares: ["audit"] });

    const steps = messageRunOrder(handler, "archived.record", LINKS);

    expect(steps.map((step) => step.id)).toEqual(["guard:system_user", "message-middleware:audit", "handler"]);
  });

  it("is the handler alone when nothing else runs, though it gets a builtin", () => {
    const query = getByName(SHOP_MANIFEST.queries, "list_products");

    const steps = messageRunOrder({ ...query, middlewares: [] }, "list_products", LINKS);

    expect(steps.map((step) => step.id)).toEqual(["handler"]);
  });
});

describe("effectRunOrder", () => {
  it("runs the middlewares, then the dependencies, then the handler, and leaves the builtins out", () => {
    expect(shopEffectOrder("charge_card")).toEqual([
      "effect-middleware:log_slow_effects",
      "dependency:examples.shop.infrastructure.Settings",
      "dependency:payment_session",
      "handler",
    ]);
  });

  it("has the dependencies of every lifetime, each said in its kind", () => {
    const steps = effectRunOrder(getByName(SHOP_MANIFEST.effects, "record_audit"), SHOP_MANIFEST, LINKS);

    expect(steps.map((step) => step.kind)).toEqual([
      "effect middleware",
      "dependency · application",
      "dependency · message",
      "handler",
    ]);
  });

  it("creates each dependency after those its factory gets, in the order of the parameters, a shared one once", () => {
    const manifest = buildManifest({
      dependencies: [
        buildDependency("clock", { factory: getting("wallets.clock") }),
        buildDependency("ledger", { factory: getting("wallets.ledger", "clock") }),
        buildDependency("mailer", { factory: getting("wallets.mailer", "clock") }),
      ],
    });
    const effect = buildEffect("pay", { handler: getting("wallets.pay", "mailer", "ledger") });

    const steps = effectRunOrder(effect, manifest, LINKS);

    expect(steps.map((step) => step.id)).toEqual([
      "dependency:clock",
      "dependency:mailer",
      "dependency:ledger",
      "handler",
    ]);
  });

  it("stops at a cycle, which fidem rejects", () => {
    const manifest = buildManifest({
      dependencies: [
        buildDependency("left", { factory: getting("wallets.left", "right") }),
        buildDependency("right", { factory: getting("wallets.right", "left") }),
      ],
    });
    const effect = buildEffect("spin", { handler: getting("wallets.spin", "left") });

    expect(effectRunOrder(effect, manifest, LINKS).map((step) => step.id)).toEqual([
      "dependency:right",
      "dependency:left",
      "handler",
    ]);
  });

  it("is the handler alone without middlewares and dependencies", () => {
    expect(effectRunOrder(buildEffect("tick"), buildManifest(), LINKS).map((step) => step.id)).toEqual(["handler"]);
  });
});
