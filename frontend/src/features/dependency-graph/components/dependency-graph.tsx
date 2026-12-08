import { useState } from "react";

import { LayeredGraph } from "@/components/graph/layered-graph";
import { nodesThrough } from "@/components/graph/walk";
import { useManifestLinks } from "@/entities/manifest/hooks/manifest-links";
import { buildDependencyGraph } from "@/features/dependency-graph/utils/dependency-graph";
import { toGraphNode } from "@/features/dependency-graph/utils/graph-node";
import type { Manifest } from "@/protocol.gen";

/**
 * The DI graph of the role: which dependencies the effects and the factories get. A picked node keeps what it needs
 * and what needs it as they are and dims the rest, so a dependency shows who uses it.
 */
export function DependencyGraph({ manifest }: { manifest: Manifest }) {
  const links = useManifestLinks();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const graph = buildDependencyGraph(manifest);
  if (graph.nodes.length === 0) {
    return <p className="text-muted-foreground">The manifest declares no effects or dependencies.</p>;
  }
  return (
    <div className="flex flex-col gap-3">
      <p className="text-muted-foreground text-sm">
        Dependencies lead to the effects and the factories that get them. Pick a node to see what it needs and what
        needs it.
      </p>
      <LayeredGraph
        label="DI graph"
        nodes={graph.nodes.map((node) => ({ ...toGraphNode(node, links), selectable: true }))}
        links={graph.links}
        highlighted={selectedId === null ? undefined : nodesThrough(graph, selectedId)}
        onSelect={setSelectedId}
      />
    </div>
  );
}
