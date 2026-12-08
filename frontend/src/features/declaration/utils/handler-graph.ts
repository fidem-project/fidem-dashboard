import { withRunOrder } from "@/components/graph/graph";
import type { Graph } from "@/components/graph/walk";
import { argumentLinks } from "@/entities/manifest/utils/argument-links";
import { dependencyNodeId, middlewareNodeId } from "@/entities/manifest/utils/manifest-node";
import { findByName } from "@/entities/manifest/utils/find-by-name";
import type { Dependency, Manifest, Query } from "@/protocol.gen";

/** What the engine runs for a message: a command, a query and an event handler share it. */
export type MessageHandlerFields = Pick<Query, "handler" | "middlewares" | "guards" | "inputs">;

/** A node of the graph of a message handler. A dependency is a builtin, such as `message`. */
export type HandlerGraphNode =
  | { readonly kind: "input" | "guard" | "middleware"; readonly id: string; readonly name: string }
  | { readonly kind: "dependency"; readonly id: string; readonly dependency: Dependency }
  | { readonly kind: "handler"; readonly id: string; readonly label: string };

/** The handler is one per graph. */
export const HANDLER_NODE_ID = "handler";

/**
 * How a message handler runs: the inputs and the builtins lead to the guards, the middlewares and the handler that get
 * them, and dashed links take the order of running, the guards first, then the middlewares from the outer one, then
 * the handler. A builtin is in the graph only when something gets it.
 */
export function buildHandlerGraph(
  handler: MessageHandlerFields,
  label: string,
  manifest: Manifest,
): Graph<HandlerGraphNode> {
  const guards = new Set(handler.guards);
  const inputs = new Set(handler.inputs);
  const builtins = new Map<string, Dependency>();
  const sourceOf = (name: string) => {
    if (guards.has(name)) {
      return guardNodeId(name);
    }
    if (inputs.has(name)) {
      return inputNodeId(name);
    }
    const dependency = findByName(manifest.dependencies, name);
    if (dependency === undefined) {
      return undefined;
    }
    builtins.set(name, dependency);
    return dependencyNodeId(name);
  };
  const values = [
    ...handler.guards.flatMap((guard) =>
      argumentLinks(guardNodeId(guard), findByName(manifest.guards, guard)?.function.arguments ?? [], sourceOf),
    ),
    ...handler.middlewares.flatMap((middleware) =>
      argumentLinks(
        middlewareNodeId(middleware),
        findByName(manifest.message_middlewares, middleware)?.function.arguments ?? [],
        sourceOf,
      ),
    ),
    ...argumentLinks(HANDLER_NODE_ID, handler.handler.arguments, sourceOf),
  ];
  const order = [...handler.guards.map(guardNodeId), ...handler.middlewares.map(middlewareNodeId), HANDLER_NODE_ID];
  return {
    nodes: [
      ...handler.inputs.map((name) => ({ kind: "input" as const, id: inputNodeId(name), name })),
      ...[...builtins.values()].map((dependency) => ({
        kind: "dependency" as const,
        id: dependencyNodeId(dependency.name),
        dependency,
      })),
      ...handler.guards.map((name) => ({ kind: "guard" as const, id: guardNodeId(name), name })),
      ...handler.middlewares.map((name) => ({ kind: "middleware" as const, id: middlewareNodeId(name), name })),
      { kind: "handler", id: HANDLER_NODE_ID, label },
    ],
    links: withRunOrder(values, order),
  };
}

function guardNodeId(name: string): string {
  return `guard:${name}`;
}

function inputNodeId(name: string): string {
  return `input:${name}`;
}
