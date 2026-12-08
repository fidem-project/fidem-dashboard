import type { GraphNode } from "@/components/graph/graph";
import { declarationPath } from "@/config/paths";
import type { ManifestLinks } from "@/entities/manifest/hooks/manifest-links";
import { handlerAnchorId } from "@/entities/manifest/utils/anchor";
import { handlerLabel } from "@/entities/manifest/utils/handler-label";
import type { ExecutionNode } from "@/features/execution-graph/utils/execution-graph";

/** The node as the canvas shows it: its kind, color and marks, and the page it leads to on the same manifest. */
export function toGraphNode(node: ExecutionNode, { role, search }: ManifestLinks): GraphNode {
  switch (node.kind) {
    case "command":
      return {
        id: node.id,
        kind: "command",
        tone: "blue",
        label: node.name,
        link: { pathname: declarationPath(role, "command", node.name), search },
        marks: node.staged ? ["staged"] : [],
        selectable: true,
      };
    case "event":
      return {
        id: node.id,
        kind: "event",
        tone: "amber",
        label: node.name,
        link: { pathname: declarationPath(role, "event", node.name), search },
        marks: [],
        selectable: false,
      };
    case "handler":
      return {
        id: node.id,
        kind: "event handler",
        tone: "violet",
        label: handlerLabel(node.event, node.name),
        link: { pathname: declarationPath(role, "event", node.event), search, hash: handlerAnchorId(node.name) },
        marks: node.staged ? ["staged"] : [],
        selectable: false,
      };
  }
}
