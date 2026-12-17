import { type SubmitEvent, useId } from "react";

import { HeadedSection } from "@/components/headed-section";
import { Button } from "@/components/ui/button";
import { useManifestLinks } from "@/entities/manifest/hooks/manifest-links";
import { findByName } from "@/entities/manifest/utils/find-by-name";
import { useRegistry } from "@/entities/registry/registry-context";
import { findRole } from "@/entities/registry/registry-tree";
import { ExecutionProgress } from "@/features/execution/components/execution-progress";
import { InstanceField } from "@/features/execution/components/instance-field";
import { JsonField } from "@/features/execution/components/json-field";
import { KeyField } from "@/features/execution/components/key-field";
import { useEditedInputs, useExecution, useExecutionStore } from "@/features/execution/hooks/execution-context";
import type { ExecutionState, MessageRef } from "@/features/execution/stores/execution-store";
import { blockReason, type InputField } from "@/features/execution/utils/block-reason";
import type { ExecutableKind } from "@/features/execution/utils/executable-kind";
import { isKeyOfAnotherMessage, keyOfMessage } from "@/features/execution/utils/idempotency-key";
import { executableInstances, pickInstance } from "@/features/execution/utils/instance-choice";
import { inputSkeleton, messageSkeleton } from "@/features/execution/utils/json-skeleton";
import { parseInput, parseMessage } from "@/features/execution/utils/parse-json-field";
import type { Command, Instance, Manifest, Query } from "@/protocol.gen";

/**
 * The execution of a command or a query on an instance that runs the shown manifest. The section shows while some
 * instance allows it, and then while it keeps what the user has typed or run.
 */
export function ExecuteSection({
  kind,
  request,
  manifest,
  hash,
}: {
  kind: ExecutableKind;
  request: Command | Query;
  manifest: Manifest;
  /** The hash of the manifest. */
  hash: string;
}) {
  const { role: roleRef } = useManifestLinks();
  const ref: MessageRef = { role: roleRef, name: request.name, version: request.version };
  const execution = useExecution(ref);
  const { connection, snapshot } = useRegistry();
  const role = snapshot === null ? undefined : findRole(snapshot.registry, roleRef);
  const instances = executableInstances(role, hash);
  if (instances.length === 0 && !isUsed(execution)) {
    return null;
  }
  return (
    <HeadedSection title="Execute">
      <ExecuteForm
        kind={kind}
        request={request}
        manifest={manifest}
        messageRef={ref}
        execution={execution}
        instances={instances}
        isConnected={connection === "connected"}
      />
      <ExecutionProgress roleRef={roleRef} run={execution.run} />
    </HeadedSection>
  );
}

function isUsed({ message, keys, run }: ExecutionState): boolean {
  return message !== null || keys.typed !== null || run !== null;
}

function ExecuteForm({
  kind,
  request,
  manifest,
  messageRef,
  execution,
  instances,
  isConnected,
}: {
  kind: ExecutableKind;
  request: Command | Query;
  manifest: Manifest;
  messageRef: MessageRef;
  execution: ExecutionState;
  /** The instances the message can run on. */
  instances: readonly Instance[];
  /** Whether the frontend is connected to the server. */
  isConnected: boolean;
}) {
  const store = useExecutionStore();
  const { app } = messageRef.role;
  const editedInputs = useEditedInputs(app);
  const reasonId = useId();

  const messageText = execution.message ?? messageSkeleton(request.schema);
  const message = parseMessage(messageText);
  const idempotencyKey = keyOfMessage(execution.keys, messageText);
  const inputs = request.inputs.map((name): InputField => {
    const text = editedInputs.get(name) ?? inputSkeleton(findByName(manifest.inputs, name)?.schema ?? null);
    return { name, text, parsed: parseInput(text) };
  });
  const reason = blockReason({
    kind,
    isConnected,
    run: execution.run,
    instances,
    instanceId: execution.instanceId,
    message,
    inputs,
    idempotencyKey,
  });

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const instance = pickInstance(instances, execution.instanceId);
    if (reason !== null || instance === undefined || !message.ok) {
      return;
    }
    void store.execute(messageRef, {
      target: { instance: instance.id, connectedAt: instance.connected_at },
      messageText,
      message: message.value,
      inputs: Object.fromEntries(inputs.map(({ name, parsed }) => [name, parsed.ok ? parsed.value : null])),
      sendsKey: kind === "command",
    });
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <InstanceField
        instances={instances}
        chosenId={execution.instanceId}
        onChoose={(instanceId) => {
          store.chooseInstance(messageRef, instanceId);
        }}
      />
      <JsonField
        label="Message"
        text={messageText}
        error={message.ok ? null : message.error}
        onChange={(text) => {
          store.editMessage(messageRef, text);
        }}
      />
      {inputs.map(({ name, text, parsed }) => (
        <JsonField
          key={name}
          label={
            <>
              Input <code className="font-mono">{name}</code>
            </>
          }
          hint={`Kept for the other messages of ${app} until the page is reloaded.`}
          text={text}
          error={parsed.ok ? null : parsed.error}
          onChange={(edited) => {
            store.editInput(app, name, edited);
          }}
        />
      ))}
      {kind === "command" && (
        <KeyField
          value={idempotencyKey}
          isOfAnotherMessage={isKeyOfAnotherMessage(execution.keys, messageText)}
          onChange={(value) => {
            store.typeKey(messageRef, value);
          }}
          onGenerate={() => {
            store.generateKey(messageRef, messageText);
          }}
        />
      )}
      <div className="flex flex-wrap items-center gap-3">
        {/* Not `disabled`: the button would lose the focus once the execution starts. */}
        <Button type="submit" aria-disabled={reason !== null} aria-describedby={reason === null ? undefined : reasonId}>
          Execute {kind}
        </Button>
        {reason !== null && (
          <p id={reasonId} className="text-muted-foreground text-sm">
            {reason}
          </p>
        )}
      </div>
    </form>
  );
}
