import type { GraphNode, NodeTone } from "@/components/graph/graph";
import type { ManifestLinks } from "@/entities/manifest/hooks/manifest-links";
import { catalogEntryTo } from "@/entities/manifest/utils/manifest-to";
import type { Dependency } from "@/protocol.gen";

/** The nodes tell the lifetimes apart by color, and say the lifetime in words as well. */
const LIFETIME_TONES = {
  application: "slate",
  service: "cyan",
  message: "amber",
  transaction: "emerald",
  effect: "rose",
} as const satisfies Record<Dependency["lifetime"], NodeTone>;

/** The node of a dependency: the effects and the factories refer to it by name. */
export function dependencyNodeId(name: string): string {
  return `dependency:${name}`;
}

/**
 * A dependency as a node, in the DI graph and in the run order of an effect: its lifetime above the name, in words and
 * by color, and a mark on a builtin one, which has no factory. The name leads to its entry in the catalog.
 */
export function dependencyNode(dependency: Dependency, links: ManifestLinks): GraphNode {
  return {
    id: dependencyNodeId(dependency.name),
    kind: `dependency · ${dependency.lifetime}`,
    tone: LIFETIME_TONES[dependency.lifetime],
    label: dependency.name,
    link: catalogEntryTo(links, "dependency", dependency.name),
    marks: dependency.factory === null ? ["built-in"] : [],
  };
}
