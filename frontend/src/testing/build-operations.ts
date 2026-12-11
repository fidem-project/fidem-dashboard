import type { InstanceOperations, OperationSummary } from "@/protocol.gen";

/** The connection of the agent the operations of the tests belong to. */
export const CONNECTED_AT = "2026-12-11T10:00:00.000Z";

/** 14:03:21.123 of 11 December 2026 in the time zone of the tests, in Unix seconds as the agent sends it. */
export const STARTED_AT = new Date(2026, 11, 11, 14, 3, 21, 123).getTime() / 1000;

/** A command `transfer` started at `STARTED_AT` that succeeded in 12 ms with five steps. */
export function buildOperationSummary(id: number, fields: Partial<OperationSummary> = {}): OperationSummary {
  return {
    id,
    kind: "command_handler",
    name: "transfer",
    message_id: `message-${id.toString()}`,
    started_at: STARTED_AT,
    duration: 0.012,
    status: "succeeded",
    error_type: null,
    steps: 5,
    dropped_steps: 0,
    ...fields,
  };
}

/** A running operation: no duration yet, and the step counter of its start. */
export function runningOperation(id: number, fields: Partial<OperationSummary> = {}): OperationSummary {
  return buildOperationSummary(id, { status: "running", duration: null, steps: 1, ...fields });
}

/** The notification of the list of the instance: the full state by default. */
export function operationsOf(
  instance: string,
  operations: readonly OperationSummary[],
  {
    full = true,
    dropped = 0,
    connectedAt = CONNECTED_AT,
  }: { full?: boolean; dropped?: number; connectedAt?: string } = {},
): InstanceOperations {
  return { instance, connected_at: connectedAt, operations: { full, dropped, operations: [...operations] } };
}
