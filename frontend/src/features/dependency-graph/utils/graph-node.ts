import type { GraphNode } from "@/components/graph/graph";
import type { ManifestLinks } from "@/entities/manifest/hooks/manifest-links";
import { dependencyNode } from "@/entities/manifest/utils/manifest-node";
import { declarationTo } from "@/entities/manifest/utils/manifest-to";
import type { DependencyGraphNode } from "@/features/dependency-graph/utils/dependency-graph";

/** The node as the canvas shows it: an effect leads to its page, a dependency to the catalog. */
export function toGraphNode(node: DependencyGraphNode, links: ManifestLinks): GraphNode {
  switch (node.kind) {
    case "effect":
      return {
        id: node.id,
        kind: "effect",
        tone: "blue",
        label: node.effect.name,
        link: declarationTo(links, "effect", node.effect.name),
      };
    case "dependency":
      return dependencyNode(node.dependency, links);
  }
}
