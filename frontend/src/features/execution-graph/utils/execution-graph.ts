import type { Link } from "@/components/graph/graph";
import type { Graph } from "@/components/graph/walk";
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

/**
 * Commands lead to the events they publish, an event to its handlers, a handler to the events it publishes. The
 * manifest already lists the declared subclasses of a declared base, so the names match as they are. Queries publish
 * no events, and which effects a handler yields is not known statically, so neither is in the graph.
 */
export function buildExecutionGraph(manifest: Manifest): Graph<ExecutionNode> {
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

/** The node of a command or an event in the graph. */
export function declarationNodeId(kind: "command" | "event", name: string): string {
  return `${kind}:${name}`;
}
