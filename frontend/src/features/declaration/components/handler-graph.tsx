import type { GraphNode } from "@/components/graph/graph";
import { LayeredGraph } from "@/components/graph/layered-graph";
import { LinkLegend } from "@/components/graph/link-legend";
import { type ManifestLinks, useManifestLinks } from "@/entities/manifest/hooks/manifest-links";
import { dependencyNode, middlewareNode } from "@/entities/manifest/utils/manifest-node";
import { catalogEntryTo } from "@/entities/manifest/utils/manifest-to";
import {
  buildHandlerGraph,
  type HandlerGraphNode,
  type MessageHandlerFields,
} from "@/features/declaration/utils/handler-graph";
import type { Manifest } from "@/protocol.gen";

/** The graph of a message handler: what flows into the guards, the middlewares and the handler, and their order. */
export function HandlerGraph({
  handler,
  label,
  manifest,
}: {
  handler: MessageHandlerFields;
  /** The name of the handler: the message, or the event and the handler of an event. */
  label: string;
  manifest: Manifest;
}) {
  const links = useManifestLinks();
  const graph = buildHandlerGraph(handler, label, manifest);
  return (
    <div className="flex flex-col gap-3">
      <LinkLegend />
      <LayeredGraph
        label={`Handler graph of ${label}`}
        nodes={graph.nodes.map((node) => toGraphNode(node, links))}
        links={graph.links}
      />
    </div>
  );
}

/**
 * A guard, an input and a middleware lead to their entries in the catalog. A builtin has none to lead to, as in the
 * bindings of the parameters, and the handler is on this page.
 */
function toGraphNode(node: HandlerGraphNode, links: ManifestLinks): GraphNode {
  switch (node.kind) {
    case "input":
      return {
        id: node.id,
        kind: "input",
        tone: "lime",
        label: node.name,
        link: catalogEntryTo(links, "input", node.name),
      };
    case "guard":
      return {
        id: node.id,
        kind: "guard",
        tone: "orange",
        label: node.name,
        link: catalogEntryTo(links, "guard", node.name),
      };
    case "middleware":
      return middlewareNode("message-middleware", node.name, links);
    case "dependency":
      return dependencyNode(node.dependency, undefined);
    case "handler":
      return { id: node.id, kind: "handler", tone: "violet", label: node.label };
  }
}
