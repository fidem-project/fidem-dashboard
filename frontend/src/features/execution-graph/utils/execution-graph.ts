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
    const id = commandId(command.name);
    nodes.push({ kind: "command", id, name: command.name, staged: command.kind === "staged" });
    links.push(...command.events.map((event) => ({ source: id, target: eventId(event) })));
  }
  for (const event of manifest.events) {
    nodes.push({ kind: "event", id: eventId(event.name), name: event.name });
    for (const handler of event.handlers) {
      const id = `handler:${handlerLabel(event.name, handler.name)}`;
      nodes.push({ kind: "handler", id, event: event.name, name: handler.name, staged: handler.kind === "staged" });
      links.push({ source: eventId(event.name), target: id });
      links.push(...handler.events.map((published) => ({ source: id, target: eventId(published) })));
    }
  }
  return { nodes, links };
}

/** The node and every node its links lead to, through cycles as well. */
export function reachableFrom(graph: ExecutionGraph, start: string): ReadonlySet<string> {
  const targets = new Map<string, string[]>();
  for (const { source, target } of graph.links) {
    const sourceTargets = targets.get(source);
    if (sourceTargets === undefined) {
      targets.set(source, [target]);
    } else {
      sourceTargets.push(target);
    }
  }
  const reached = new Set([start]);
  // A set visits the ids added while it is iterated, so the loop walks the graph breadth first.
  for (const id of reached) {
    for (const target of targets.get(id) ?? []) {
      reached.add(target);
    }
  }
  return reached;
}

function commandId(name: string): string {
  return `command:${name}`;
}

function eventId(name: string): string {
  return `event:${name}`;
}
