import type { Link } from "@/components/graph/graph";

/** Nodes, each with an id, and the links between them. */
export interface Graph<N extends { readonly id: string }> {
  readonly nodes: readonly N[];
  readonly links: readonly Link[];
}

type AnyGraph = Graph<{ readonly id: string }>;

/** The node and every node its links lead to, through cycles as well. */
export function reachableFrom(graph: AnyGraph, start: string): ReadonlySet<string> {
  return walk(targetsOf(graph.links), start);
}

/** The node and every node that leads to it, through cycles as well. */
export function leadingTo(graph: AnyGraph, end: string): ReadonlySet<string> {
  return walk(targetsOf(graph.links.map(reverse)), end);
}

/** The nodes a node takes part in the paths of: the node, every node that leads to it and every node it leads to. */
export function nodesThrough(graph: AnyGraph, through: string): ReadonlySet<string> {
  return new Set([...leadingTo(graph, through), ...reachableFrom(graph, through)]);
}

/** The part of the graph a node takes part in: the nodes through it with the links between them. */
export function pathsThrough<N extends { readonly id: string }>(graph: Graph<N>, through: string): Graph<N> {
  return subgraph(graph, nodesThrough(graph, through));
}

/** The nodes with the ids and the links between them. */
export function subgraph<N extends { readonly id: string }>(graph: Graph<N>, ids: ReadonlySet<string>): Graph<N> {
  return {
    nodes: graph.nodes.filter((node) => ids.has(node.id)),
    links: graph.links.filter((link) => ids.has(link.source) && ids.has(link.target)),
  };
}

function reverse(link: Link): Link {
  return { ...link, source: link.target, target: link.source };
}

/** The nodes each node links to. */
function targetsOf(links: readonly Link[]): ReadonlyMap<string, readonly string[]> {
  const targets = new Map<string, string[]>();
  for (const { source, target } of links) {
    const sourceTargets = targets.get(source);
    if (sourceTargets === undefined) {
      targets.set(source, [target]);
    } else {
      sourceTargets.push(target);
    }
  }
  return targets;
}

/** The start and every node the targets lead to, through cycles as well. */
function walk(targets: ReadonlyMap<string, readonly string[]>, start: string): ReadonlySet<string> {
  const reached = new Set([start]);
  // A set visits the ids added while it is iterated, so the loop walks the graph breadth first.
  for (const id of reached) {
    for (const target of targets.get(id) ?? []) {
      reached.add(target);
    }
  }
  return reached;
}
