import type { OperationMetrics } from "@/protocol.gen";

/** The kind of an operation: the handler of a command, of a query or of an event. */
export type OperationKind = OperationMetrics["kind"];

/** The kinds of operations as the tables show them. */
export const OPERATION_KIND_LABELS = {
  command_handler: "command",
  query_handler: "query",
  event_handler: "event handler",
} as const satisfies Record<OperationKind, string>;
