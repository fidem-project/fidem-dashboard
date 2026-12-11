import { describe, expect, it } from "vitest";

import { FINISHED_LIMIT, mergeOperations, type OperationList } from "@/entities/operations/operation-list";
import { buildOperationSummary, CONNECTED_AT, operationsOf, runningOperation } from "@/testing/build-operations";

const INSTANCE = "web-1:41";

function ids(list: OperationList): number[] {
  return list.operations.map(({ id }) => id);
}

/** The finished operations from 1 up to the count. */
function finished(count: number) {
  return Array.from({ length: count }, (_, index) => buildOperationSummary(index + 1));
}

describe("mergeOperations", () => {
  it("takes the full state as the list, with its connection", () => {
    const list = mergeOperations(null, operationsOf(INSTANCE, [buildOperationSummary(1), runningOperation(2)]));

    expect(list).toEqual({
      connectedAt: CONNECTED_AT,
      operations: [buildOperationSummary(1), runningOperation(2)],
    });
  });

  it("replaces the operations of the changes by number and adds the new ones in the order of numbers", () => {
    const list = mergeOperations(null, operationsOf(INSTANCE, [buildOperationSummary(1), runningOperation(2)]));

    const merged = mergeOperations(
      list,
      operationsOf(INSTANCE, [buildOperationSummary(2, { status: "failed" }), runningOperation(3)], { full: false }),
    );

    expect(merged.operations).toEqual([
      buildOperationSummary(1),
      buildOperationSummary(2, { status: "failed" }),
      runningOperation(3),
    ]);
  });

  it("starts from the changes when there is no list yet", () => {
    const list = mergeOperations(null, operationsOf(INSTANCE, [runningOperation(7)], { full: false }));

    expect(ids(list)).toEqual([7]);
  });

  it("replaces the whole list with a full state, as a new connection of the agent sends it", () => {
    const list = mergeOperations(null, operationsOf(INSTANCE, [buildOperationSummary(41), runningOperation(42)]));

    const merged = mergeOperations(list, operationsOf(INSTANCE, [runningOperation(1)], { connectedAt: "later" }));

    expect(merged).toEqual({ connectedAt: "later", operations: [runningOperation(1)] });
  });

  it("keeps the last finished operations by number and every running one", () => {
    const list = mergeOperations(
      null,
      operationsOf(INSTANCE, [runningOperation(1), ...finished(FINISHED_LIMIT).slice(1)]),
    );

    const merged = mergeOperations(
      list,
      operationsOf(INSTANCE, [buildOperationSummary(FINISHED_LIMIT + 1), buildOperationSummary(FINISHED_LIMIT + 2)], {
        full: false,
      }),
    );

    // 2 was the oldest finished one: it gives way to the two new ones, while the running 1 stays.
    expect(ids(merged)).toEqual([1, ...Array.from({ length: FINISHED_LIMIT }, (_, index) => index + 3)]);
  });

  it("does not count the operations the notification dropped", () => {
    const list = mergeOperations(null, operationsOf(INSTANCE, [buildOperationSummary(1)]));

    const merged = mergeOperations(
      list,
      operationsOf(INSTANCE, [buildOperationSummary(5)], { full: false, dropped: 3 }),
    );

    expect(ids(merged)).toEqual([1, 5]);
  });
});
