import type { To } from "react-router";

/** The colors of the kinds of nodes: a graph picks one for each of its kinds. */
export type NodeTone = "blue" | "violet" | "amber" | "slate" | "cyan" | "emerald" | "rose" | "orange" | "lime" | "teal";

/**
 * A node the dashboard builds from a manifest, in a graph or in a run order: a declaration, named and linked to its
 * page or entry.
 */
export interface GraphNode {
  readonly id: string;
  /** What the node is, shown above its label: `command`, `event`. */
  readonly kind: string;
  readonly tone: NodeTone;
  readonly label: string;
  /** The page the label leads to; a node without one, such as a builtin, is named in plain text. */
  readonly link?: To;
  /** Short marks after the label, such as `staged`; none by default. */
  readonly marks?: readonly string[];
  /** A click or Enter picks a selectable node, and the graph reports it; a node is not selectable by default. */
  readonly selectable?: boolean;
}

/** A graph has at most one link from a node to another, so the pair names it. */
export interface Link {
  readonly source: string;
  readonly target: string;
}

export function linkId(source: string, target: string): string {
  return `${source}->${target}`;
}
