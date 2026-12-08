import type { To } from "react-router";

import type { GraphNode, NodeTone } from "@/components/graph/graph";
import type { ManifestLinks } from "@/entities/manifest/hooks/manifest-links";
import { catalogEntryTo } from "@/entities/manifest/utils/manifest-to";
import type { Dependency } from "@/protocol.gen";

// The nodes several graphs share, drawn alike in each of them.

/** The graphs tell the lifetimes apart by color, and say the lifetime in words as well. */
const LIFETIME_TONES = {
  application: "slate",
  service: "cyan",
  message: "amber",
  transaction: "emerald",
  effect: "rose",
} as const satisfies Record<Dependency["lifetime"], NodeTone>;

/** The node of a dependency in any graph: the effects, the factories and the guards refer to it by name. */
export function dependencyNodeId(name: string): string {
  return `dependency:${name}`;
}

/**
 * A dependency as a node: its lifetime above the name, in words and by color, and a mark on a builtin one, which has
 * no factory. The link leads to its entry in the catalog, a node without it is named in plain text.
 */
export function dependencyNode(dependency: Dependency, link: To | undefined): GraphNode {
  return {
    id: dependencyNodeId(dependency.name),
    kind: `dependency · ${dependency.lifetime}`,
    tone: LIFETIME_TONES[dependency.lifetime],
    label: dependency.name,
    link,
    marks: dependency.factory === null ? ["built-in"] : [],
  };
}

export function middlewareNodeId(name: string): string {
  return `middleware:${name}`;
}

/** A middleware of messages or of effects, linked to its entry in the catalog. */
export function middlewareNode(
  kind: "message-middleware" | "effect-middleware",
  name: string,
  links: ManifestLinks,
): GraphNode {
  return {
    id: middlewareNodeId(name),
    kind: kind.replace("-", " "),
    tone: "teal",
    label: name,
    link: catalogEntryTo(links, kind, name),
  };
}
