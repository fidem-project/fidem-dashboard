import { describe, expect, it } from "vitest";

import { mergeOperation, type OperationFeed } from "@/entities/operations/operation-feed";
import { buildOperationSummary, buildStep, operationOf, rootStep, runningOperation } from "@/testing/build-operations";

const INSTANCE = "web-1:41";
const RUNNING = runningOperation(42);

function stepsOf(feed: OperationFeed): string[] {
  return [...feed.steps.values()]
    .sort((a, b) => a.index - b.index)
    .map((step) => `${step.index.toString()} ${step.name}`);
}

describe("mergeOperation", () => {
  it("replaces the steps by index and takes the summary of the notification", () => {
    const full = mergeOperation(
      null,
      operationOf(INSTANCE, RUNNING, [rootStep(RUNNING), buildStep(1, { duration: null })]),
    );
    const finished = buildOperationSummary(42, { steps: 3 });

    const merged = mergeOperation(
      full,
      operationOf(INSTANCE, finished, [buildStep(1, { name: "ended" }), buildStep(2)], { full: false }),
    );

    expect(stepsOf(merged)).toEqual(["0 transfer", "1 ended", "2 step_2"]);
    expect(merged.summary).toBe(finished);
  });

  it("replaces everything with the full state", () => {
    const old = mergeOperation(null, operationOf(INSTANCE, RUNNING, [rootStep(RUNNING), buildStep(1), buildStep(2)]));

    const merged = mergeOperation(old, operationOf(INSTANCE, RUNNING, [rootStep(RUNNING)]));

    expect(stepsOf(merged)).toEqual(["0 transfer"]);
  });
});
