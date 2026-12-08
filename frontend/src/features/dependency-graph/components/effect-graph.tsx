import { LayeredGraph } from "@/components/graph/layered-graph";
import { LinkLegend } from "@/components/graph/link-legend";
import { useManifestLinks } from "@/entities/manifest/hooks/manifest-links";
import { buildEffectGraph, effectNodeId } from "@/features/dependency-graph/utils/dependency-graph";
import { toGraphNode } from "@/features/dependency-graph/utils/graph-node";
import type { Effect, Manifest } from "@/protocol.gen";

/**
 * The graph of the handler of an effect, on the page of the effect: the dependencies it gets and the middlewares that
 * run before it. The effect is the page itself, so its node has no link.
 */
export function EffectGraph({ manifest, effect }: { manifest: Manifest; effect: Effect }) {
  const links = useManifestLinks();
  const graph = buildEffectGraph(manifest, effect);
  const id = effectNodeId(effect.name);
  const nodes = graph.nodes.map((node) => toGraphNode(node, links));
  return (
    <div className="flex flex-col gap-3">
      <LinkLegend />
      <LayeredGraph
        label={`Handler graph of the effect ${effect.name}`}
        nodes={nodes.map((node) => (node.id === id ? { ...node, link: undefined } : node))}
        links={graph.links}
      />
    </div>
  );
}
