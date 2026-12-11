import { cn } from "cn";

import { Fact } from "@/components/fact";
import { NO_VALUE } from "@/entities/metrics/format-load";
import {
  formatOperationDuration,
  formatStartDateTime,
  formatStepCount,
  startDate,
} from "@/features/operations/utils/format-operation";
import type { OperationSummary } from "@/protocol.gen";

/** The facts of the operation. The counters of the steps come with each notification, a running operation too. */
export function OperationFacts({
  summary,
  duration,
}: {
  summary: OperationSummary;
  /** Seconds, `null` while it cannot be known: the operation runs and nothing updates its feed. */
  duration: number | null;
}) {
  const startedAt = startDate(summary.started_at);
  return (
    <dl className="flex flex-col gap-1 text-sm">
      <Fact term="Status">
        <span className={cn(summary.status === "failed" && "text-destructive")}>{summary.status}</span>
      </Fact>
      <Fact term="Started">
        <time dateTime={startedAt.toISOString()}>{formatStartDateTime(startedAt)}</time>
      </Fact>
      <Fact term="Duration">
        <span className="tabular-nums">{duration === null ? NO_VALUE : formatOperationDuration(duration)}</span>
      </Fact>
      <Fact term="Message ID">
        <code className="font-mono">{summary.message_id}</code>
      </Fact>
      <Fact term="Steps">
        <span className="tabular-nums">{formatStepCount(summary.steps, summary.dropped_steps)}</span>
      </Fact>
    </dl>
  );
}
