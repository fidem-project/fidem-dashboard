import type { InstanceOperations, OperationSummary } from "@/protocol.gen";

/** The finished operations the list keeps, the last ones by number, as the agent and the server do. */
export const FINISHED_LIMIT = 200;

/** The operations of an instance: all the running ones and the last finished ones. */
export interface OperationList {
  /** The connection of the agent the numbers of the operations belong to. */
  readonly connectedAt: string;
  /** By number, the oldest first. */
  readonly operations: readonly OperationSummary[];
}

/**
 * The list after the notification, by the rules of the server: the full state replaces the list, the changes replace or
 * add operations by number. `dropped` of the notification is not counted: the operations it counts are older than the
 * last finished ones the list keeps.
 */
export function mergeOperations(
  list: OperationList | null,
  { connected_at: connectedAt, operations: { full, operations } }: InstanceOperations,
): OperationList {
  const byId = new Map((full || list === null ? [] : list.operations).map((operation) => [operation.id, operation]));
  for (const operation of operations) {
    byId.set(operation.id, operation);
  }
  const merged = [...byId.values()].sort((a, b) => a.id - b.id);
  return { connectedAt, operations: withoutOldFinished(merged) };
}

/** Keeps the last finished operations by number and every running one, in the given order. */
function withoutOldFinished(operations: readonly OperationSummary[]): readonly OperationSummary[] {
  const finished = operations.filter(({ status }) => status !== "running");
  const old = new Set(finished.slice(0, Math.max(0, finished.length - FINISHED_LIMIT)));
  return old.size === 0 ? operations : operations.filter((operation) => !old.has(operation));
}
