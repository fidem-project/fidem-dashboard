import { useState } from "react";

import { LayeredGraph } from "@/components/graph/layered-graph";
import { useManifestLinks } from "@/entities/manifest/hooks/manifest-links";
import { reachableFrom } from "@/components/graph/walk";
import { buildExecutionGraph } from "@/features/execution-graph/utils/execution-graph";
import { toGraphNode } from "@/features/execution-graph/utils/graph-node";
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
        highlighted={selectedId === null ? undefined : reachableFrom(graph, selectedId)}
        onSelect={setSelectedId}
      />
    </div>
  );
}
