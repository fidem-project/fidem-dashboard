import { LayeredGraph } from "@/components/graph/layered-graph";
import { useManifestLinks } from "@/entities/manifest/hooks/manifest-links";
import { pathsThrough } from "@/components/graph/walk";
import { buildExecutionGraph, declarationNodeId } from "@/features/execution-graph/utils/execution-graph";
import { toGraphNode } from "@/features/execution-graph/utils/graph-node";
import type { Manifest } from "@/protocol.gen";

/**
 * The part of the execution graph a command or an event takes part in, on its own page: what leads to it and what
 * follows from it. The node of the page is marked. A declaration with no links still shows its node alone, so the
 * reader sees it leads nowhere rather than a missing graph. Nothing is picked here: the whole part is the subject.
 */
export function LocalExecutionGraph({
  manifest,
  kind,
  name,
}: {
  manifest: Manifest;
  kind: "command" | "event";
  name: string;
}) {
  const links = useManifestLinks();
  const id = declarationNodeId(kind, name);
  const graph = pathsThrough(buildExecutionGraph(manifest), id);
  return (
    <LayeredGraph
      label={`Execution graph of the ${kind} ${name}`}
      nodes={graph.nodes.map((node) => toGraphNode(node, links))}
      links={graph.links}
      current={id}
    />
  );
}
