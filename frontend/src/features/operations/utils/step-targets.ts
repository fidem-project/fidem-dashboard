import type { PagedDeclaration } from "@/config/paths";
import { anchorId, type EntryKind } from "@/entities/manifest/utils/anchor";
import { findByName } from "@/entities/manifest/utils/find-by-name";
import { type DeclarationTarget, operationTarget } from "@/entities/manifest/utils/operation-target";
import type { OperationFeed } from "@/entities/operations/operation-feed";
import type { Manifest, OperationStep } from "@/protocol.gen";

/** Where the name of a step leads: a page of the role, or an entry of its catalog by its anchor. */
export type StepTarget = DeclarationTarget | { readonly kind: "catalog"; readonly anchor: string };

type Declared = readonly { readonly name: string }[];

/**
 * The places of the steps of the feed in the manifest, by step index. A step the manifest does not declare, such as
 * an undeclared effect, has none, and neither has a transaction: the manifest does not list them.
 */
export function stepTargets(manifest: Manifest, feed: OperationFeed): ReadonlyMap<number, StepTarget> {
  const targets = new Map<number, StepTarget>();
  for (const step of feed.steps.values()) {
    const target = stepTarget(manifest, step, feed);
    if (target !== undefined) {
      targets.set(step.index, target);
    }
  }
  return targets;
}

function stepTarget(
  manifest: Manifest,
  step: OperationStep,
  { summary, steps }: OperationFeed,
): StepTarget | undefined {
  switch (step.kind) {
    case "command_handler":
    case "query_handler":
    case "event_handler":
    case "message_handler":
      // The handler is named after its operation, and only the operation tells a command from a query.
      return operationTarget(manifest, summary);
    case "guard":
      return declaredEntry(manifest.guards, "guard", step.name);
    case "message_middleware":
      return middlewareEntry(manifest.message_middlewares, "message-middleware", summary.name, step.name);
    case "effect_middleware": {
      const effect = owningEffect(step, steps);
      return effect === undefined
        ? undefined
        : middlewareEntry(manifest.effect_middlewares, "effect-middleware", effect.name, step.name);
    }
    case "effect":
    case "effect_handler":
      return declaredPage(manifest.effects, "effect", step.name);
    case "dependency_open":
    case "dependency_close":
      return declaredEntry(manifest.dependencies, "dependency", step.name);
    case "event":
      return declaredPage(manifest.events, "event", step.name);
    case "transaction":
      return undefined;
  }
}

function declaredPage(declared: Declared, kind: PagedDeclaration, name: string): StepTarget | undefined {
  return findByName(declared, name) === undefined ? undefined : { kind, name };
}

function declaredEntry(declared: Declared, kind: EntryKind, name: string): StepTarget | undefined {
  return findByName(declared, name) === undefined ? undefined : { kind: "catalog", anchor: anchorId(kind, name) };
}

/**
 * A step names a middleware as its declaration does, while the manifest names a middleware of the own list of its
 * owner `owner.middleware`: the own list may give the name of a shared middleware to another one.
 */
function middlewareEntry(declared: Declared, kind: EntryKind, owner: string, name: string): StepTarget | undefined {
  return declaredEntry(declared, kind, `${owner}.${name}`) ?? declaredEntry(declared, kind, name);
}

/** The effect an effect middleware runs for: an outer middleware of the same effect may be its parent. */
function owningEffect(step: OperationStep, steps: ReadonlyMap<number, OperationStep>): OperationStep | undefined {
  const parent = step.parent === null ? undefined : steps.get(step.parent);
  if (parent === undefined || parent.kind === "effect") {
    return parent;
  }
  return owningEffect(parent, steps);
}
