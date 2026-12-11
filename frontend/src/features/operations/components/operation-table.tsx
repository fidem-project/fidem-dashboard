import { cn } from "cn";
import { Link } from "react-router";

import { HeaderCell, NumberCell } from "@/components/table-cells";
import { OperationName } from "@/entities/manifest/components/operation-name";
import { OPERATION_KIND_LABELS } from "@/entities/manifest/utils/operation-kind";
import { NO_VALUE } from "@/entities/metrics/format-load";
import {
  formatOperationDuration,
  formatStartTime,
  formatStepCount,
  startDate,
} from "@/features/operations/utils/format-operation";
import { useNow } from "@/hooks/use-now";
import type { Manifest, OperationSummary } from "@/protocol.gen";

/** How often the duration of a running operation grows. */
const TICK_MS = 1_000;

/**
 * The operations in the given order. A name leads to its page once the manifest is known and declares it, otherwise
 * it is plain text.
 */
export function OperationTable({
  operations,
  operationPath,
  manifest,
  isConnected,
}: {
  operations: readonly OperationSummary[];
  /** The page of the operation with the number. */
  operationPath: (id: number) => string;
  manifest: Manifest | null;
  /** A running operation of an instance that is gone will not finish: its duration is unknown. */
  isConnected: boolean;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <caption className="sr-only">Operations</caption>
        <thead className="text-muted-foreground">
          <tr className="border-b">
            <HeaderCell>Started</HeaderCell>
            <HeaderCell>Kind</HeaderCell>
            <HeaderCell>Operation</HeaderCell>
            <HeaderCell>Status</HeaderCell>
            <HeaderCell isNumeric>Duration</HeaderCell>
            <HeaderCell isNumeric>Steps</HeaderCell>
            <th scope="col" className="py-2 ps-4 text-start font-medium">
              Error
            </th>
          </tr>
        </thead>
        <tbody>
          {operations.map((operation) => (
            <OperationRow
              key={operation.id}
              operation={operation}
              path={operationPath(operation.id)}
              manifest={manifest}
              isConnected={isConnected}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function OperationRow({
  operation,
  path,
  manifest,
  isConnected,
}: {
  operation: OperationSummary;
  path: string;
  manifest: Manifest | null;
  isConnected: boolean;
}) {
  const startedAt = startDate(operation.started_at);
  return (
    <tr className="border-b align-baseline last:border-b-0">
      <th scope="row" className="py-2 pe-4 text-start font-normal whitespace-nowrap tabular-nums">
        <Link to={path} className="underline underline-offset-4">
          #{operation.id}{" "}
          <time dateTime={startedAt.toISOString()} title={startedAt.toLocaleString()} className="text-muted-foreground">
            {formatStartTime(startedAt)}
          </time>
        </Link>
      </th>
      <td className="text-muted-foreground py-2 pe-4 whitespace-nowrap">{OPERATION_KIND_LABELS[operation.kind]}</td>
      <td className="py-2 pe-4">
        <OperationName operation={operation} manifest={manifest} />
      </td>
      <td className={cn("py-2 pe-4", operation.status === "failed" && "text-destructive")}>{operation.status}</td>
      <NumberCell>
        <Duration operation={operation} isConnected={isConnected} />
      </NumberCell>
      <NumberCell>{formatSteps(operation)}</NumberCell>
      {/* The error follows the numbers, so its gap is at the start. */}
      <td className="py-2 ps-4">
        {operation.error_type !== null && (
          <code className="font-mono [overflow-wrap:anywhere]">{operation.error_type}</code>
        )}
      </td>
    </tr>
  );
}

function Duration({ operation, isConnected }: { operation: OperationSummary; isConnected: boolean }) {
  if (operation.duration !== null) {
    return formatOperationDuration(operation.duration);
  }
  return isConnected ? <RunningDuration startedAt={operation.started_at} /> : NO_VALUE;
}

/** Ticks on its own, so only the rows of the running operations rerender each second. */
function RunningDuration({ startedAt }: { startedAt: number }) {
  const now = useNow(TICK_MS);
  // The clocks of the agent and of the browser differ: an operation is never shorter than nothing.
  return formatOperationDuration(Math.max(0, now / 1000 - startedAt));
}

/** The agent counts the steps of a running operation only once it finishes. */
function formatSteps({ status, steps, dropped_steps: droppedSteps }: OperationSummary): string {
  if (status === "running") {
    return NO_VALUE;
  }
  return formatStepCount(steps, droppedSteps);
}
