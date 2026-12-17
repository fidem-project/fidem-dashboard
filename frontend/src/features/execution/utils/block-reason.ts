import type { ExecutionRun } from "@/features/execution/stores/execution-store";
import type { ExecutableKind } from "@/features/execution/utils/executable-kind";
import type { ParsedField } from "@/features/execution/utils/parse-json-field";
import type { Instance } from "@/protocol.gen";

/** The field of an input of guards. */
export interface InputField {
  readonly name: string;
  readonly text: string;
  readonly parsed: ParsedField<unknown>;
}

/** Why the message cannot run now, `null` when it can. The first reason that holds is the one to show. */
export function blockReason({
  kind,
  isConnected,
  run,
  instances,
  instanceId,
  message,
  inputs,
  idempotencyKey,
}: {
  kind: ExecutableKind;
  /** Whether the frontend is connected to the server. */
  isConnected: boolean;
  run: ExecutionRun | null;
  /** The instances the message can run on. */
  instances: readonly Instance[];
  /** The ID of the chosen instance, `null` for any. */
  instanceId: string | null;
  message: ParsedField<unknown>;
  inputs: readonly InputField[];
  idempotencyKey: string;
}): string | null {
  if (run?.status === "running") {
    return `The ${kind} is running.`;
  }
  if (!isConnected) {
    return "There is no connection to the server.";
  }
  if (instances.length === 0) {
    return "No connected instance with this code allows the execution.";
  }
  if (instanceId !== null && !instances.some(({ id }) => id === instanceId)) {
    return `Instance ${instanceId} is not available: choose another one.`;
  }
  if (!message.ok) {
    return "Fix the message.";
  }
  const invalidInput = inputs.find(({ parsed }) => !parsed.ok);
  if (invalidInput !== undefined) {
    return `Fix the input ${invalidInput.name}.`;
  }
  if (kind === "command" && idempotencyKey === "") {
    return "The idempotency key is empty.";
  }
  return null;
}
