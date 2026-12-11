import { cn } from "cn";
import { ChevronRight } from "lucide-react";
import { type CSSProperties, type ReactNode, useId, useState } from "react";

import { Preformatted } from "@/components/preformatted";
import { CatalogLink } from "@/entities/manifest/components/catalog-link";
import { DeclarationLink } from "@/entities/manifest/components/declaration-link";
import { NO_VALUE } from "@/entities/metrics/format-load";
import { formatDivision, formatOperationDuration, formatStepKind } from "@/features/operations/utils/format-operation";
import type { StepTarget } from "@/features/operations/utils/step-targets";
import type { StepNode } from "@/features/operations/utils/step-tree";
import { divisions, divisionStep, fractionOf, stepSpan } from "@/features/operations/utils/timeline";
import type { OperationStep, StepError } from "@/protocol.gen";

/** The exception a cancellation closes each open step with: not a failure, so it is not red. */
const CANCELLED_ERROR = "asyncio.exceptions.CancelledError";

/** The columns of the header and of each step: the name takes about two fifths of the width, the bars the rest. */
const ROW_GRID = "grid grid-cols-[minmax(0,2fr)_5.5rem_minmax(0,3fr)] items-center gap-x-3";

/** The scale every bar is drawn on. */
export interface Scale {
  /** Seconds from the start of the operation. */
  readonly end: number;
  /** Whether the feed is followed: a running step of a feed that is not grows no longer and has no duration. */
  readonly isLive: boolean;
}

/**
 * The steps of the operation as a tree of rows over one scale. The tree is a nested list, so the find of the browser
 * searches it and a screen reader reads it level by level; the bars are for the eye only.
 */
export function StepWaterfall({
  tree,
  scale,
  targets,
  droppedSteps,
}: {
  tree: StepNode;
  scale: Scale;
  /** Where the names of the steps lead, by step index: a step without a place shows its name as text. */
  targets: ReadonlyMap<number, StepTarget>;
  droppedSteps: number;
}) {
  const [collapsed, setCollapsed] = useState<ReadonlySet<number>>(() => new Set());
  const step = divisionStep(scale.end);
  const handleToggle = (index: number) => {
    setCollapsed((previous) => {
      const next = new Set(previous);
      if (!next.delete(index)) {
        next.add(index);
      }
      return next;
    });
  };
  return (
    <div
      className="flex flex-col text-sm"
      // The grid of every bar repeats with the step of the divisions of the scale.
      style={{ "--division": step === null ? "100%" : `${((step / scale.end) * 100).toString()}%` } as CSSProperties}
    >
      <div aria-hidden className={cn(ROW_GRID, "text-muted-foreground border-b pb-1")}>
        <span>Step</span>
        <span className="text-end">Duration</span>
        <Divisions end={scale.end} />
      </div>
      <StepList
        nodes={[tree]}
        depth={0}
        scale={scale}
        targets={targets}
        collapsed={collapsed}
        onToggle={handleToggle}
      />
      {droppedSteps > 0 && (
        <p className="text-muted-foreground pt-1">
          {droppedSteps.toString()} {droppedSteps === 1 ? "step" : "steps"} dropped
        </p>
      )}
    </div>
  );
}

/** The labels of the divisions over the bars: the first starts at 0, the others are centered on their place. */
function Divisions({ end }: { end: number }) {
  return (
    <BarArea className="h-5">
      {divisions(end).map((seconds) => (
        <span
          key={seconds}
          className="absolute whitespace-nowrap tabular-nums not-first:-translate-x-1/2"
          style={{ left: `${(fractionOf(seconds, end) * 100).toString()}%` }}
        >
          {formatDivision(seconds)}
        </span>
      ))}
    </BarArea>
  );
}

function StepList({
  nodes,
  depth,
  scale,
  targets,
  collapsed,
  onToggle,
}: {
  nodes: readonly StepNode[];
  depth: number;
  scale: Scale;
  targets: ReadonlyMap<number, StepTarget>;
  collapsed: ReadonlySet<number>;
  onToggle: (index: number) => void;
}) {
  return (
    <ul role="list">
      {nodes.map((node) => (
        <li key={node.step.index}>
          <StepRow
            node={node}
            depth={depth}
            scale={scale}
            target={targets.get(node.step.index)}
            isExpanded={!collapsed.has(node.step.index)}
            onToggle={onToggle}
          />
          {node.children.length > 0 && !collapsed.has(node.step.index) && (
            <StepList
              nodes={node.children}
              depth={depth + 1}
              scale={scale}
              targets={targets}
              collapsed={collapsed}
              onToggle={onToggle}
            />
          )}
        </li>
      ))}
    </ul>
  );
}

function StepRow({
  node: { step, children, attempt },
  depth,
  scale,
  target,
  isExpanded,
  onToggle,
}: {
  node: StepNode;
  depth: number;
  scale: Scale;
  target: StepTarget | undefined;
  isExpanded: boolean;
  onToggle: (index: number) => void;
}) {
  const [isErrorShown, setIsErrorShown] = useState(false);
  const errorId = useId();
  const kind = formatStepKind(step.kind);
  return (
    <div style={{ "--depth": depth } as CSSProperties}>
      <div className={cn(ROW_GRID, "py-0.5")}>
        <div className="flex min-w-0 items-center gap-1.5 ps-[calc(var(--depth)*1rem)]">
          {children.length > 0 ? (
            <button
              type="button"
              aria-expanded={isExpanded}
              aria-label={`Steps of ${kind} ${step.name}`}
              onClick={() => {
                onToggle(step.index);
              }}
              className="text-muted-foreground hover:text-foreground shrink-0 rounded-sm"
            >
              <ChevronRight aria-hidden className={cn("size-4 transition-transform", isExpanded && "rotate-90")} />
            </button>
          ) : (
            <span className="size-4 shrink-0" />
          )}
          <span className="text-muted-foreground shrink-0">{kind}</span>
          <span className="truncate font-mono" title={step.name}>
            <StepName name={step.name} target={target} />
          </span>
          {attempt !== null && <span className="text-muted-foreground shrink-0">attempt {attempt.toString()}</span>}
          {step.error !== null && (
            <button
              type="button"
              aria-expanded={isErrorShown}
              aria-controls={errorId}
              onClick={() => {
                setIsErrorShown(!isErrorShown);
              }}
              title={step.error.type}
              // The type takes the room the name leaves, but no less than a few letters: the name comes first.
              className={cn(
                "min-w-[8ch] flex-1 basis-0 truncate rounded-sm text-start font-mono underline decoration-dotted underline-offset-4",
                isCancellation(step.error) ? "text-muted-foreground" : "text-destructive",
              )}
            >
              {step.error.type}
            </button>
          )}
        </div>
        <span className="text-end tabular-nums">{formatStepDuration(step, scale)}</span>
        <BarArea className="h-5 bg-[repeating-linear-gradient(to_right,var(--color-border)_0_1px,transparent_1px_var(--division))]">
          <StepMark step={step} end={scale.end} />
        </BarArea>
      </div>
      {step.error !== null && isErrorShown && (
        <div id={errorId} className="ps-[calc(var(--depth)*1rem+1.375rem)] pb-1">
          <Preformatted>{formatError(step.error)}</Preformatted>
        </div>
      )}
    </div>
  );
}

/** The name of a step, a link to its place in the manifest when it has one. */
function StepName({ name, target }: { name: string; target: StepTarget | undefined }) {
  if (target === undefined) {
    return name;
  }
  if (target.kind === "catalog") {
    return <CatalogLink anchor={target.anchor}>{name}</CatalogLink>;
  }
  return <DeclarationLink {...target}>{name}</DeclarationLink>;
}

/**
 * The column of the bars. Its end leaves room for the label of the last division, so the positions are fractions of
 * an inner box without that room.
 */
function BarArea({ className, children }: { className: string; children: ReactNode }) {
  return (
    <div className="pe-8">
      <div className={cn("relative", className)}>{children}</div>
    </div>
  );
}

/** A bar from the start of the step to its end, or a mark for an event: it is published at an instant. */
function StepMark({ step, end }: { step: OperationStep; end: number }) {
  const { start, finish } = stepSpan(step, end);
  if (step.kind === "event") {
    return (
      <span
        className="bg-chart-2 absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rotate-45"
        style={{ left: `${(start * 100).toString()}%` }}
      />
    );
  }
  return (
    <span
      className={cn(
        "absolute inset-y-1 rounded-sm",
        step.error === null && "bg-chart-1",
        step.error !== null && (isCancellation(step.error) ? "bg-muted-foreground" : "bg-destructive"),
      )}
      style={{ left: `${(start * 100).toString()}%`, width: `max(2px, ${((finish - start) * 100).toString()}%)` }}
    />
  );
}

/** A running step lasts until the end of the scale while the feed is followed, and is unknown once it is not. */
function formatStepDuration(step: OperationStep, { end, isLive }: Scale): string {
  if (step.duration !== null) {
    return formatOperationDuration(step.duration);
  }
  return isLive ? formatOperationDuration(Math.max(0, end - step.offset)) : NO_VALUE;
}

/** The type, then the text as Python prints the last line of a traceback. */
function formatError({ type, message }: StepError): string {
  return message === "" ? type : `${type}: ${message}`;
}

function isCancellation(error: StepError): boolean {
  return error.type === CANCELLED_ERROR;
}
