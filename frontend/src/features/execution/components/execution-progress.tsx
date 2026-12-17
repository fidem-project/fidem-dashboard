import type { ReactNode } from "react";
import { Link } from "react-router";

import { Fact } from "@/components/fact";
import { Preformatted } from "@/components/preformatted";
import { StatusRegion } from "@/components/status-message";
import { instanceOperationsPath, operationPath, type RoleRef } from "@/config/paths";
import { formatError } from "@/entities/operations/format-error";
import type { ExecutionRun, ExecutionTarget } from "@/features/execution/stores/execution-store";
import type { ExecutionOutcome } from "@/features/execution/utils/execution-outcome";
import { useNow } from "@/hooks/use-now";

const TICK_MS = 1_000;

/** The running execution or the outcome of the last one. Screen readers announce its first line only. */
export function ExecutionProgress({ roleRef, run }: { roleRef: RoleRef; run: ExecutionRun | null }) {
  return (
    <div className="flex flex-col gap-3">
      <StatusRegion>
        {run?.status === "running" && <p>Running on {run.target.instance}…</p>}
        {run?.status === "finished" && <OutcomeTitle outcome={run.outcome} instance={run.target.instance} />}
      </StatusRegion>
      {run?.status === "running" && (
        <>
          <ElapsedTime startedAt={run.startedAt} />
          <InstanceOperationsLink roleRef={roleRef} instance={run.target.instance} />
        </>
      )}
      {run?.status === "finished" && <OutcomeDetails roleRef={roleRef} target={run.target} outcome={run.outcome} />}
    </div>
  );
}

const OUTCOME_TITLES = {
  succeeded: "Succeeded",
  failed: "Failed",
  "not-executed": "Not executed",
  unknown: "Outcome unknown",
} as const satisfies Record<ExecutionOutcome["kind"], string>;

function OutcomeTitle({ outcome, instance }: { outcome: ExecutionOutcome; instance: string }) {
  return (
    <p className={outcome.kind === "succeeded" ? "font-medium" : "text-destructive font-medium"}>
      {OUTCOME_TITLES[outcome.kind]} on {instance}
    </p>
  );
}

function OutcomeDetails({
  roleRef,
  target,
  outcome,
}: {
  roleRef: RoleRef;
  target: ExecutionTarget;
  outcome: ExecutionOutcome;
}) {
  switch (outcome.kind) {
    case "succeeded": {
      const { result, result_error: resultError, message_id: messageId, operation } = outcome.result;
      return (
        <>
          <OperationFacts roleRef={roleRef} target={target} messageId={messageId} operation={operation} />
          {resultError === null ? (
            <Preformatted>{JSON.stringify(result, null, 2)}</Preformatted>
          ) : (
            <Reason>No result to show: {resultError}</Reason>
          )}
        </>
      );
    }
    case "failed": {
      const { message_id: messageId, operation } = outcome.failure;
      return (
        <>
          <OperationFacts roleRef={roleRef} target={target} messageId={messageId} operation={operation} />
          <Preformatted>{formatError(outcome.failure)}</Preformatted>
        </>
      );
    }
    case "not-executed":
      return (
        <>
          <Reason>{outcome.reason}</Reason>
          <p className="text-muted-foreground">Nothing has run, so it is safe to try again.</p>
        </>
      );
    case "unknown":
      return (
        <>
          <Reason>{outcome.reason}</Reason>
          <p>The operation may have run: look for it among the operations before you try again.</p>
          <InstanceOperationsLink roleRef={roleRef} instance={target.instance} />
        </>
      );
    default:
      return outcome satisfies never;
  }
}

/** The text of the server or the serializer, which may have several lines. */
function Reason({ children }: { children: ReactNode }) {
  return <p className="[overflow-wrap:anywhere] whitespace-pre-wrap">{children}</p>;
}

/** The operation in the feed of the instance, as far as it has started. */
function OperationFacts({
  roleRef,
  target,
  messageId,
  operation,
}: {
  roleRef: RoleRef;
  target: ExecutionTarget;
  messageId: string | null;
  operation: number | null;
}) {
  return (
    <dl className="flex flex-col gap-1 text-sm">
      {operation !== null && (
        <Fact term="Operation">
          <Link
            to={operationPath(roleRef, target.instance, target.connectedAt, operation)}
            className="underline underline-offset-4"
          >
            #{operation}
          </Link>
        </Fact>
      )}
      {messageId !== null && (
        <Fact term="Message ID">
          <code className="font-mono">{messageId}</code>
        </Fact>
      )}
    </dl>
  );
}

function InstanceOperationsLink({ roleRef, instance }: { roleRef: RoleRef; instance: string }) {
  return (
    <p>
      <Link to={instanceOperationsPath(roleRef, instance)} className="underline underline-offset-4">
        Operations of {instance}
      </Link>
    </p>
  );
}

function ElapsedTime({ startedAt }: { startedAt: number }) {
  const seconds = Math.max(0, Math.floor((useNow(TICK_MS) - startedAt) / 1000));
  return <p className="text-muted-foreground text-sm tabular-nums">{seconds} s</p>;
}
