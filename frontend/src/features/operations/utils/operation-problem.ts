import type { RpcError } from "@/lib/rpc-client";
import { INSTANCE_NOT_FOUND, OPERATION_NOT_FOUND } from "@/lib/rpc-errors";
import type { Instance } from "@/protocol.gen";

/** Why nothing updates the feed of an operation any longer. */
export type OperationProblem =
  | { readonly kind: "not-connected" }
  | { readonly kind: "reconnected" }
  | { readonly kind: "gone" }
  | { readonly kind: "error"; readonly message: string };

/**
 * The first of the problems of the feed, `null` while it is followed. The problems seen in the registry come first:
 * the errors of the subscription follow from them.
 */
export function operationProblem({
  instance,
  connectedAt,
  error,
}: {
  /** The instance in the last snapshot of the registry, `null` while it is not connected. */
  instance: Instance | null;
  /** The connection of the address, `null` when the address has none. */
  connectedAt: string | null;
  error: RpcError | null;
}): OperationProblem | null {
  if (instance === null || error?.code === INSTANCE_NOT_FOUND) {
    return { kind: "not-connected" };
  }
  if (connectedAt !== null && instance.connected_at !== connectedAt) {
    return { kind: "reconnected" };
  }
  if (connectedAt === null || error?.code === OPERATION_NOT_FOUND) {
    return { kind: "gone" };
  }
  return error === null ? null : { kind: "error", message: error.message };
}
