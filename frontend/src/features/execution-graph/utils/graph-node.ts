import type { GraphNode } from "@/components/graph/graph";
import type { ManifestLinks } from "@/entities/manifest/hooks/manifest-links";
import { handlerAnchorId } from "@/entities/manifest/utils/anchor";
import { declarationTo } from "@/entities/manifest/utils/manifest-to";
import { handlerLabel } from "@/entities/manifest/utils/handler-label";
import type { ExecutionNode } from "@/features/execution-graph/utils/execution-graph";

/** The node as the canvas shows it: its kind, color and marks, and the page it leads to on the same manifest. */
export function toGraphNode(node: ExecutionNode, links: ManifestLinks): GraphNode {
  switch (node.kind) {
    case "command":
      return {
        id: node.id,
        kind: "command",
        tone: "blue",
        label: node.name,
        link: declarationTo(links, "command", node.name),
        marks: node.staged ? ["staged"] : [],
        selectable: true,
      };
    case "event":
      return {
        id: node.id,
        kind: "event",
        tone: "amber",
        label: node.name,
        link: declarationTo(links, "event", node.name),
      };
    case "handler":
      return {
        id: node.id,
        kind: "event handler",
        tone: "violet",
        label: handlerLabel(node.event, node.name),
        link: declarationTo(links, "event", node.event, handlerAnchorId(node.name)),
        marks: node.staged ? ["staged"] : [],
      };
  }
}
