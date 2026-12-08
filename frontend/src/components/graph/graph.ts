import type { To } from "react-router";

/** The colors of the kinds of nodes: a graph picks one for each of its kinds. */
export type NodeTone = "blue" | "violet" | "amber" | "slate" | "cyan" | "emerald" | "rose" | "orange" | "lime" | "teal";

/** A node of a graph the dashboard builds from a manifest: a declaration, named and linked to its page or entry. */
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
  /** A dashed link tells what runs after what, a solid one what flows where. */
  readonly dashed?: boolean;
}

export function linkId(source: string, target: string): string {
  return `${source}->${target}`;
}

/**
 * The links that pass values, then dashed links from each node of the order to the next one. A pair a value already
 * links needs no dashed link: the value tells the order too, and the pair keeps one link.
 */
export function withRunOrder(values: readonly Link[], order: readonly string[]): Link[] {
  const linked = new Set(values.map(({ source, target }) => linkId(source, target)));
  const links = [...values];
  for (const [index, source] of order.entries()) {
    const target = order[index + 1];
    if (target !== undefined && !linked.has(linkId(source, target))) {
      links.push({ source, target, dashed: true });
    }
  }
  return links;
}
