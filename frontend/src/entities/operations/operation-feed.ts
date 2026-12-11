import type { InstanceOperation, OperationStep, OperationSummary } from "@/protocol.gen";

/** One operation with the steps the agent recorded. */
export interface OperationFeed {
  readonly summary: OperationSummary;
  /** By index: the operation itself is 0. */
  readonly steps: ReadonlyMap<number, OperationStep>;
}

/**
 * The feed after the notification, by the rules of the server: the summary comes from the notification, the steps are
 * replaced by index, the full state replaces everything.
 */
export function mergeOperation(
  feed: OperationFeed | null,
  { operation: { full, operation: summary, steps } }: InstanceOperation,
): OperationFeed {
  const merged = new Map(full || feed === null ? [] : feed.steps);
  for (const step of steps) {
    merged.set(step.index, step);
  }
  return { summary, steps: merged };
}

/** The notification with a final status is the last one of the operation. */
export function isFinished({ status }: OperationSummary): boolean {
  return status !== "running";
}
