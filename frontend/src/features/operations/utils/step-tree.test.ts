import { describe, expect, it } from "vitest";

import { buildStepTree, type StepNode } from "@/features/operations/utils/step-tree";
import type { OperationStep } from "@/protocol.gen";
import { buildOperationSummary, buildStep, rootStep } from "@/testing/build-operations";

const ROOT = rootStep(buildOperationSummary(1));

function treeOf(...steps: OperationStep[]): StepNode {
  const tree = buildStepTree(new Map([ROOT, ...steps].map((step) => [step.index, step])));
  if (tree === null) {
    throw new Error("The feed has the operation");
  }
  return tree;
}

/** The steps from the operation in the order of the tree: their names with the depth and the attempt. */
function walk(node: StepNode, depth = 0): string[] {
  const attempt = node.attempt === null ? "" : ` attempt ${node.attempt.toString()}`;
  return [
    `${"  ".repeat(depth)}${node.step.name}${attempt}`,
    ...node.children.flatMap((child) => walk(child, depth + 1)),
  ];
}

describe("buildStepTree", () => {
  it("has no tree until the feed has the operation", () => {
    expect(buildStepTree(new Map([[1, buildStep(1)]]))).toBeNull();
  });

  it("nests the steps under their parents, the children by index", () => {
    const tree = treeOf(
      buildStep(3, { parent: 1, name: "handler" }),
      buildStep(1, { kind: "message_middleware", name: "audit" }),
      buildStep(2, { parent: 1, kind: "effect", name: "record_audit" }),
      buildStep(4, { name: "pool" }),
    );

    expect(walk(tree)).toEqual(["transfer", "  audit", "    record_audit", "    handler", "  pool"]);
  });

  it("numbers the repeated links of a message middleware", () => {
    const tree = treeOf(
      buildStep(1, { kind: "message_middleware", name: "retry_on_conflict" }),
      buildStep(2, { parent: 1, kind: "message_handler", name: "transfer" }),
      buildStep(3, { parent: 1, kind: "message_handler", name: "transfer" }),
    );

    expect(walk(tree)).toEqual(["transfer", "  retry_on_conflict", "    transfer attempt 1", "    transfer attempt 2"]);
  });

  it("numbers the handlers of an effect middleware, not the dependencies opened around them", () => {
    const tree = treeOf(
      buildStep(1, { name: "get_rate" }),
      buildStep(2, { parent: 1, kind: "effect_middleware", name: "retry" }),
      buildStep(3, { parent: 2, kind: "dependency_open", name: "client" }),
      buildStep(4, { parent: 2, kind: "effect_handler", name: "get_rate" }),
      buildStep(5, { parent: 2, kind: "dependency_close", name: "client" }),
      buildStep(6, { parent: 2, kind: "dependency_open", name: "client" }),
      buildStep(7, { parent: 2, kind: "effect_handler", name: "get_rate" }),
      buildStep(8, { parent: 2, kind: "dependency_close", name: "client" }),
    );

    expect(walk(tree).slice(3)).toEqual([
      "      client",
      "      get_rate attempt 1",
      "      client",
      "      client",
      "      get_rate attempt 2",
      "      client",
    ]);
  });

  it("does not number the effects of a middleware itself", () => {
    const tree = treeOf(
      buildStep(1, { kind: "message_middleware", name: "audit" }),
      buildStep(2, { parent: 1, kind: "effect", name: "record_audit" }),
      buildStep(3, { parent: 1, kind: "effect", name: "record_audit" }),
      buildStep(4, { parent: 1, kind: "message_handler", name: "transfer" }),
    );

    expect(walk(tree).slice(1)).toEqual(["  audit", "    record_audit", "    record_audit", "    transfer"]);
  });

  it("does not number the same effects and events of a handler", () => {
    const tree = treeOf(
      buildStep(1, { kind: "message_handler", name: "notify" }),
      buildStep(2, { parent: 1, kind: "effect", name: "send_email" }),
      buildStep(3, { parent: 1, kind: "effect", name: "send_email" }),
      buildStep(4, { parent: 1, kind: "event", name: "notified" }),
      buildStep(5, { parent: 1, kind: "event", name: "notified" }),
    );

    expect(walk(tree).every((line) => !line.includes("attempt"))).toBe(true);
  });

  it("does not number the only link of a middleware", () => {
    const tree = treeOf(
      buildStep(1, { kind: "message_middleware", name: "retry_on_conflict" }),
      buildStep(2, { parent: 1, kind: "message_handler", name: "transfer" }),
    );

    expect(walk(tree).at(-1)).toBe("    transfer");
  });
});
