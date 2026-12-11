import { Link } from "react-router";

import { HeadedSection } from "@/components/headed-section";
import { StatusMessage, StatusRegion } from "@/components/status-message";
import { instanceOperationsPath, type RoleRef } from "@/config/paths";
import { isFinished, type OperationFeed } from "@/entities/operations/operation-feed";
import { FINISHED_LIMIT } from "@/entities/operations/operation-list";
import type { WatchedOperation } from "@/entities/operations/operations-store";
import { RegistryConnecting } from "@/entities/registry/components/registry-connecting";
import { OperationFacts } from "@/features/operations/components/operation-facts";
import { OperationHeading } from "@/features/operations/components/operation-heading";
import { StepWaterfall } from "@/features/operations/components/step-waterfall";
import { type OperationProblem, operationProblem } from "@/features/operations/utils/operation-problem";
import { buildStepTree } from "@/features/operations/utils/step-tree";
import { scaleEnd } from "@/features/operations/utils/timeline";
import { useNow } from "@/hooks/use-now";
import type { Instance } from "@/protocol.gen";

/** How often the scale of a running operation grows. */
const TICK_MS = 1_000;

/** The page of one operation of a connection of the instance: its facts and the waterfall of its steps. */
export function OperationView({
  roleRef,
  instanceId,
  instance,
  id,
  connectedAt,
  watched: { feed, error },
}: {
  roleRef: RoleRef;
  instanceId: string;
  /** The instance in the last snapshot of the registry: `null` while it is not connected, `undefined` before it. */
  instance: Instance | null | undefined;
  id: number;
  /** The connection of the address, `null` when the address has none. */
  connectedAt: string | null;
  watched: WatchedOperation;
}) {
  return (
    <div className="flex flex-col gap-6">
      <OperationHeading roleRef={roleRef} instanceId={instanceId} id={id} summary={feed?.summary ?? null} />
      {instance === undefined ? (
        <RegistryConnecting />
      ) : (
        <OperationBody
          roleRef={roleRef}
          instanceId={instanceId}
          id={id}
          feed={feed}
          problem={operationProblem({ instance, connectedAt, error })}
        />
      )}
    </div>
  );
}

function OperationBody({
  roleRef,
  instanceId,
  id,
  feed,
  problem,
}: {
  roleRef: RoleRef;
  instanceId: string;
  id: number;
  feed: OperationFeed | null;
  problem: OperationProblem | null;
}) {
  return (
    <>
      <StatusRegion>
        {problem !== null && (
          <StatusMessage>
            <ProblemText problem={problem} operationsPath={instanceOperationsPath(roleRef, instanceId)} id={id} />
          </StatusMessage>
        )}
      </StatusRegion>
      {feed === null ? (
        problem === null && <p className="text-muted-foreground">Loading the operation…</p>
      ) : (
        <OperationDetails feed={feed} isLive={problem === null} />
      )}
    </>
  );
}

function ProblemText({
  problem,
  operationsPath,
  id,
}: {
  problem: OperationProblem;
  operationsPath: string;
  id: number;
}) {
  switch (problem.kind) {
    case "not-connected":
      return "This instance is not connected.";
    case "reconnected":
      return (
        <>
          The instance has reconnected since: this operation is no longer followed.{" "}
          <Link to={operationsPath} className="underline underline-offset-4">
            Show the operations of the instance
          </Link>
        </>
      );
    case "gone":
      return `The instance no longer keeps operation ${id.toString()}: it keeps the last ${FINISHED_LIMIT.toString()}.`;
    case "error":
      return problem.message;
    default:
      return problem satisfies never;
  }
}

/** The facts and the steps. A running operation that is followed grows by the clock of the browser. */
function OperationDetails({ feed, isLive }: { feed: OperationFeed; isLive: boolean }) {
  const isRunning = !isFinished(feed.summary);
  const now = useNow(isLive && isRunning ? TICK_MS : null);
  const end = scaleEnd(feed, isLive ? now : null);
  const tree = buildStepTree(feed.steps);
  const duration = feed.summary.duration ?? (isLive ? end : null);
  return (
    <>
      <OperationFacts summary={feed.summary} duration={duration} />
      <HeadedSection title="Steps">
        {tree !== null && (
          <StepWaterfall tree={tree} scale={{ end, isLive }} droppedSteps={feed.summary.dropped_steps} />
        )}
      </HeadedSection>
    </>
  );
}
