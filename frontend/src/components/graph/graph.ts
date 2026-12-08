import type { To } from "react-router";

/** The colors of the kinds of nodes: a graph picks one for each of its kinds. */
export type NodeTone = "blue" | "violet" | "amber";

/** A node of a graph the dashboard builds from a manifest: a declaration, named and linked to its page. */
export interface GraphNode {
  readonly id: string;
  /** What the node is, shown above its label: `command`, `event`. */
  readonly kind: string;
  readonly tone: NodeTone;
  readonly label: string;
  /** The page the label leads to. */
  readonly link: To;
  /** Short marks after the label, such as `staged`. */
  readonly marks: readonly string[];
  /** A click or Enter picks a selectable node, and the graph reports it. */
  readonly selectable: boolean;
}
