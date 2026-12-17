import { RequestNotSentError, ConnectionClosedError, RpcError } from "@/lib/rpc-client";
import {
  EXECUTION_NOT_ALLOWED,
  INSTANCE_NOT_FOUND,
  INVALID_PARAMS,
  MESSAGE_NOT_FOUND,
  OPERATION_FAILED,
} from "@/lib/rpc-errors";
import type { ExecuteResult, OperationFailure } from "@/protocol.gen";

/** How an execution has ended. The kinds tell whether it is safe to repeat it. */
export type ExecutionOutcome =
  | { readonly kind: "succeeded"; readonly result: ExecuteResult }
  | { readonly kind: "failed"; readonly failure: OperationFailure }
  /** Refused before the operation started. */
  | { readonly kind: "not-executed"; readonly reason: string }
  /** The answer is lost or does not tell: the operation may have run. */
  | { readonly kind: "unknown"; readonly reason: string };

const REFUSALS: ReadonlySet<number> = new Set([
  INVALID_PARAMS,
  INSTANCE_NOT_FOUND,
  MESSAGE_NOT_FOUND,
  EXECUTION_NOT_ALLOWED,
]);

/** The outcome of a rejected `execute`. An internal error leaves it unknown: the agent may fail after the operation. */
export function rejectedOutcome(error: unknown): ExecutionOutcome {
  if (error instanceof RequestNotSentError) {
    return { kind: "not-executed", reason: "There is no connection to the server." };
  }
  if (error instanceof ConnectionClosedError) {
    return { kind: "unknown", reason: "The connection to the server was lost before the answer." };
  }
  if (!(error instanceof RpcError)) {
    throw error;
  }
  if (error.code === OPERATION_FAILED) {
    // The server sends `OperationFailure` with this code, and it is not validated: see `RpcClient`.
    return { kind: "failed", failure: error.data as OperationFailure };
  }
  return { kind: REFUSALS.has(error.code) ? "not-executed" : "unknown", reason: error.message };
}
