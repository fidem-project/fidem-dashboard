import type { OperationStep } from "@/protocol.gen";

type StepKind = OperationStep["kind"];

/** A step with its children by index and its attempt among the repeated links of a middleware. */
export interface StepNode {
  readonly step: OperationStep;
  readonly children: readonly StepNode[];
  /** The number of the attempt from 1, `null` for a step that is not repeated. */
  readonly attempt: number | null;
}

/** Only a middleware repeats what it runs: `Proceed` of a message middleware and `call_next` of an effect middleware. */
const REPEATING_KINDS: ReadonlySet<StepKind> = new Set(["message_middleware", "effect_middleware"]);

/**
 * The links of the chain a middleware runs: the next middleware or the handler. Its own effects and the dependencies
 * opened around the handler of an effect are not attempts.
 */
const CHAIN_KINDS: ReadonlySet<StepKind> = new Set([
  "message_middleware",
  "message_handler",
  "effect_middleware",
  "effect_handler",
]);

/** The tree of the steps from the operation itself, step 0: `null` until the feed has it. */
export function buildStepTree(steps: ReadonlyMap<number, OperationStep>): StepNode | null {
  const root = steps.get(0);
  if (root === undefined) {
    return null;
  }
  const childrenOf = groupBy(
    [...steps.values()].sort((a, b) => a.index - b.index),
    (step) => step.parent,
  );
  const toNode = (step: OperationStep, attempt: number | null): StepNode => {
    const children = childrenOf.get(step.index) ?? [];
    const attempts = REPEATING_KINDS.has(step.kind) ? numberAttempts(children) : new Map<number, number>();
    return {
      step,
      attempt,
      children: children.map((child) => toNode(child, attempts.get(child.index) ?? null)),
    };
  };
  return toNode(root, null);
}

/** The attempts of the links of the chain by step index: only of a link that runs more than once. */
function numberAttempts(children: readonly OperationStep[]): Map<number, number> {
  const links = children.filter((child) => CHAIN_KINDS.has(child.kind));
  const repeats = groupBy(links, ({ kind, name }) => JSON.stringify([kind, name]));
  const attempts = new Map<number, number>();
  for (const runs of repeats.values()) {
    if (runs.length > 1) {
      runs.forEach((run, position) => attempts.set(run.index, position + 1));
    }
  }
  return attempts;
}

/** `Map.groupBy` of ES2024, which the target of the build lacks. */
function groupBy<T, K>(items: readonly T[], keyOf: (item: T) => K): Map<K, T[]> {
  const groups = new Map<K, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    const group = groups.get(key);
    if (group === undefined) {
      groups.set(key, [item]);
    } else {
      group.push(item);
    }
  }
  return groups;
}
