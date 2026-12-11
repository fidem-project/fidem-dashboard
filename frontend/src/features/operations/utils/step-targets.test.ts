import { describe, expect, it } from "vitest";

import type { OperationFeed } from "@/entities/operations/operation-feed";
import { type StepTarget, stepTargets } from "@/features/operations/utils/step-targets";
import type { Manifest, OperationStep, OperationSummary } from "@/protocol.gen";
import { buildFunction } from "@/testing/build-manifest";
import { buildOperationSummary, buildStep, rootStep } from "@/testing/build-operations";
import { SHOP_MANIFEST } from "@/testing/fixtures/shop-manifest";

/** The feed of the operation with the steps under it. */
function feedOf(summary: OperationSummary, steps: readonly OperationStep[]): OperationFeed {
  return { summary, steps: new Map([rootStep(summary), ...steps].map((step) => [step.index, step])) };
}

/** Where each step leads, by its name: a page with its anchor or an anchor of the catalog, nothing when it has none. */
function placesOf(feed: OperationFeed, manifest: Manifest = SHOP_MANIFEST): Record<string, string | null> {
  const targets = stepTargets(manifest, feed);
  return Object.fromEntries(
    [...feed.steps.values()].map((step) => [`${step.kind} ${step.name}`, placeOf(targets.get(step.index))]),
  );
}

/** `command/place_order`, `event/order_paid#handler-ship_order`, `catalog#guard-current_customer`. */
function placeOf(target: StepTarget | undefined): string | null {
  if (target === undefined) {
    return null;
  }
  if (target.kind === "catalog") {
    return `catalog#${target.anchor}`;
  }
  const { kind, name, anchor } = target;
  return anchor === undefined ? `${kind}/${name}` : `${kind}/${name}#${anchor}`;
}

const PLACE_ORDER = buildOperationSummary(1, { name: "place_order" });

describe("stepTargets", () => {
  it("leads each kind of step of a command to its declaration", () => {
    const feed = feedOf(PLACE_ORDER, [
      buildStep(1, { kind: "guard", name: "current_customer" }),
      buildStep(2, { kind: "message_middleware", name: "retry_on_conflict" }),
      buildStep(3, { parent: 2, kind: "message_handler", name: "place_order" }),
      buildStep(4, { parent: 3, kind: "transaction", name: "examples.shop.logic.record_order" }),
      buildStep(5, { parent: 4, kind: "effect", name: "create_order" }),
      buildStep(6, { parent: 5, kind: "effect_middleware", name: "log_slow_effects" }),
      buildStep(7, { parent: 6, kind: "dependency_open", name: "store" }),
      buildStep(8, { parent: 6, kind: "effect_handler", name: "create_order" }),
      buildStep(9, { parent: 6, kind: "dependency_close", name: "store" }),
      buildStep(10, { parent: 4, kind: "event", name: "order_placed" }),
    ]);

    expect(placesOf(feed)).toEqual({
      "command_handler place_order": "command/place_order",
      "guard current_customer": "catalog#guard-current_customer",
      "message_middleware retry_on_conflict": "catalog#message-middleware-retry_on_conflict",
      "message_handler place_order": "command/place_order",
      "transaction examples.shop.logic.record_order": null,
      "effect create_order": "effect/create_order",
      "effect_middleware log_slow_effects": "catalog#effect-middleware-log_slow_effects",
      "dependency_open store": "catalog#dependency-store",
      "effect_handler create_order": "effect/create_order",
      "dependency_close store": "catalog#dependency-store",
      "event order_placed": "event/order_placed",
    });
  });

  it("leads a query and its handler to the page of the query", () => {
    const query = buildOperationSummary(1, { kind: "query_handler", name: "get_order" });
    const feed = feedOf(query, [buildStep(1, { kind: "message_handler", name: "get_order" })]);

    expect(placesOf(feed)).toEqual({
      "query_handler get_order": "query/get_order",
      "message_handler get_order": "query/get_order",
    });
  });

  it("leads a handler of an event to its anchor on the page of the event", () => {
    const handler = buildOperationSummary(1, { kind: "event_handler", name: "order_paid.ship_order" });
    const feed = feedOf(handler, [buildStep(1, { kind: "message_handler", name: "order_paid.ship_order" })]);

    expect(placesOf(feed)).toEqual({
      "event_handler order_paid.ship_order": "event/order_paid#handler-ship_order",
      "message_handler order_paid.ship_order": "event/order_paid#handler-ship_order",
    });
  });

  it("finds a middleware of the own list of the operation under the name of the operation", () => {
    const feed = feedOf(PLACE_ORDER, [buildStep(1, { kind: "message_middleware", name: "audit" })]);

    expect(placesOf(feed)["message_middleware audit"]).toBe("catalog#message-middleware-place_order.audit");
  });

  it("finds a middleware of the own list of the effect under the name of the effect, even under an outer one", () => {
    const manifest: Manifest = {
      ...SHOP_MANIFEST,
      effect_middlewares: [
        ...SHOP_MANIFEST.effect_middlewares,
        { name: "charge_card.log_slow_effects", function: buildFunction("examples.shop.payments.log_slow_charges") },
      ],
    };
    const feed = feedOf(PLACE_ORDER, [
      buildStep(1, { kind: "effect", name: "charge_card" }),
      buildStep(2, { parent: 1, kind: "effect_middleware", name: "timeout" }),
      buildStep(3, { parent: 2, kind: "effect_middleware", name: "log_slow_effects" }),
      buildStep(4, { kind: "effect", name: "send_email" }),
      buildStep(5, { parent: 4, kind: "effect_middleware", name: "log_slow_effects" }),
    ]);

    const targets = stepTargets(manifest, feed);

    expect(targets.get(3)).toEqual({ kind: "catalog", anchor: "effect-middleware-charge_card.log_slow_effects" });
    expect(targets.get(5)).toEqual({ kind: "catalog", anchor: "effect-middleware-log_slow_effects" });
    expect(targets.has(2)).toBe(false);
  });

  it("leads built-in effects and internal dependencies of fidem to their declarations", () => {
    const feed = feedOf(PLACE_ORDER, [
      buildStep(1, { kind: "effect", name: "fidem.now" }),
      buildStep(2, { kind: "dependency_open", name: "fidem.outbox_dispatcher" }),
    ]);

    expect(placesOf(feed)).toMatchObject({
      "effect fidem.now": "effect/fidem.now",
      "dependency_open fidem.outbox_dispatcher": "catalog#dependency-fidem.outbox_dispatcher",
    });
  });

  it("leads nowhere the names the manifest does not declare", () => {
    const withdraw = buildOperationSummary(1, { name: "withdraw" });
    const feed = feedOf(withdraw, [
      buildStep(1, { kind: "guard", name: "admin" }),
      buildStep(2, { kind: "message_middleware", name: "audit" }),
      buildStep(3, { kind: "message_handler", name: "withdraw" }),
      buildStep(4, { kind: "effect", name: "examples.shop.logic.Undeclared" }),
      buildStep(5, { kind: "event", name: "money_withdrawn" }),
    ]);

    expect(stepTargets(SHOP_MANIFEST, feed).size).toBe(0);
  });
});
