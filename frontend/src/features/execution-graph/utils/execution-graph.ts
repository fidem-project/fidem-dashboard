import type { Link } from "@/components/graph/layout";
import { handlerLabel } from "@/entities/manifest/utils/handler-label";
import type { Manifest } from "@/protocol.gen";

/**
 * A node of the execution graph. A handler is a node of its own for each event it handles, named after the event as
 * the operations of the engine are: `order_placed.reserve_stock`.
 */
export type ExecutionNode =
  | { readonly kind: "command"; readonly id: string; readonly name: string; readonly staged: boolean }
  | { readonly kind: "event"; readonly id: string; readonly name: string }
  | {
      readonly kind: "handler";
      readonly id: string;
      readonly event: string;
      readonly name: string;
      readonly staged: boolean;
    };

export interface ExecutionGraph {
  readonly nodes: readonly ExecutionNode[];
  readonly links: readonly Link[];
}

/**
 * Commands lead to the events they publish, an event to its handlers, a handler to the events it publishes. The
 * manifest already lists the declared subclasses of a declared base, so the names match as they are. Queries publish
 * no events, and which effects a handler yields is not known statically, so neither is in the graph.
 */
export function buildExecutionGraph(manifest: Manifest): ExecutionGraph {
  const nodes: ExecutionNode[] = [];
  const links: Link[] = [];
  for (const command of manifest.commands) {
    const id = declarationNodeId("command", command.name);
    nodes.push({ kind: "command", id, name: command.name, staged: command.kind === "staged" });
    links.push(...command.events.map((event) => ({ source: id, target: declarationNodeId("event", event) })));
  }
  for (const event of manifest.events) {
    nodes.push({ kind: "event", id: declarationNodeId("event", event.name), name: event.name });
    for (const handler of event.handlers) {
      const id = `handler:${handlerLabel(event.name, handler.name)}`;
      nodes.push({ kind: "handler", id, event: event.name, name: handler.name, staged: handler.kind === "staged" });
      links.push({ source: declarationNodeId("event", event.name), target: id });
      links.push(...handler.events.map((published) => ({ source: id, target: declarationNodeId("event", published) })));
    }
  }
  return { nodes, links };
}

/** The node and every node its links lead to, through cycles as well. */
export function reachableFrom(graph: ExecutionGraph, start: string): ReadonlySet<string> {
  return walk(targetsOf(graph.links), start);
}

/**
 * The part of the graph a node takes part in: the node, every node that leads to it and every node it leads to, with
 * the links between them.
 */
export function pathsThrough(graph: ExecutionGraph, through: string): ExecutionGraph {
  const leadingTo = walk(targetsOf(graph.links.map(reverse)), through);
  const ids = new Set([...leadingTo, ...reachableFrom(graph, through)]);
  return {
    nodes: graph.nodes.filter((node) => ids.has(node.id)),
    links: graph.links.filter((link) => ids.has(link.source) && ids.has(link.target)),
  };
}

/** The node of a command or an event in the graph. */
export function declarationNodeId(kind: "command" | "event", name: string): string {
  return `${kind}:${name}`;
}

function reverse({ source, target }: Link): Link {
  return { source: target, target: source };
}

/** The nodes each node links to. */
function targetsOf(links: readonly Link[]): ReadonlyMap<string, readonly string[]> {
  const targets = new Map<string, string[]>();
  for (const { source, target } of links) {
    const sourceTargets = targets.get(source);
    if (sourceTargets === undefined) {
      targets.set(source, [target]);
    } else {
      sourceTargets.push(target);
    }
  }
  return targets;
}

/** The start and every node the targets lead to, through cycles as well. */
function walk(targets: ReadonlyMap<string, readonly string[]>, start: string): ReadonlySet<string> {
  const reached = new Set([start]);
  // A set visits the ids added while it is iterated, so the loop walks the graph breadth first.
  for (const id of reached) {
    for (const target of targets.get(id) ?? []) {
      reached.add(target);
    }
  }
  return reached;
}
