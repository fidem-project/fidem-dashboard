import { useState } from "react";

import type { GraphNode } from "@/components/graph/graph";
import { LayeredGraph } from "@/components/graph/layered-graph";
import { declarationPath } from "@/config/paths";
import { type ManifestLinks, useManifestLinks } from "@/entities/manifest/hooks/manifest-links";
import { handlerAnchorId } from "@/entities/manifest/utils/anchor";
import { handlerLabel } from "@/entities/manifest/utils/handler-label";
import {
  buildExecutionGraph,
  type ExecutionNode,
  reachableFrom,
} from "@/features/execution-graph/utils/execution-graph";
import type { Manifest } from "@/protocol.gen";

/**
 * The execution graph of the role: what each command leads to through events and their handlers. A picked command
 * keeps its subgraph as it is and dims the rest. The layout and the pick belong to one manifest, so the page starts
 * the graph afresh with another one.
 */
export function ExecutionGraph({ manifest }: { manifest: Manifest }) {
  const links = useManifestLinks();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const graph = buildExecutionGraph(manifest);
  if (graph.nodes.length === 0) {
    return <p className="text-muted-foreground">The manifest declares no commands or events.</p>;
  }
  return (
    <div className="flex flex-col gap-3">
      <p className="text-muted-foreground text-sm">
        Commands lead to the events they publish, events to their handlers. Pick a command to see what it runs.
      </p>
      <LayeredGraph
        label="Execution graph"
        nodes={graph.nodes.map((node) => toGraphNode(node, links))}
        links={graph.links}
        highlighted={selectedId === null ? null : reachableFrom(graph, selectedId)}
        onSelect={setSelectedId}
      />
    </div>
  );
}

function toGraphNode(node: ExecutionNode, { role, search }: ManifestLinks): GraphNode {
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
