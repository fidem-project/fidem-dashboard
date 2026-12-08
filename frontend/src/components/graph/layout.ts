import ELK from "elkjs/lib/elk.bundled.js";

export interface Position {
  readonly x: number;
  readonly y: number;
}

export interface SizedNode {
  readonly id: string;
  readonly width: number;
  readonly height: number;
}

export interface Link {
  readonly source: string;
  readonly target: string;
}

// The bundled ELK lays out in the main thread: the graphs of a manifest have tens of nodes, a worker would not pay off.
const elk = new ELK();

const LAYOUT_OPTIONS = {
  "elk.algorithm": "layered",
  "elk.direction": "RIGHT",
  "elk.edgeRouting": "SPLINES",
  "elk.spacing.nodeNode": "24",
  "elk.layered.spacing.nodeNodeBetweenLayers": "64",
  "elk.spacing.componentComponent": "48",
} as const;

/** The top left corners of the nodes, laid out in layers from left to right along the links. */
export async function layOut(
  nodes: readonly SizedNode[],
  links: readonly Link[],
): Promise<ReadonlyMap<string, Position>> {
  const graph = await elk.layout({
    id: "root",
    layoutOptions: LAYOUT_OPTIONS,
    children: nodes.map(({ id, width, height }) => ({ id, width, height })),
    edges: links.map(({ source, target }) => ({ id: linkId(source, target), sources: [source], targets: [target] })),
  });
  return new Map(graph.children?.map(({ id, x = 0, y = 0 }) => [id, { x, y }]));
}

/** A graph has at most one link from a node to another, so the pair names the link. */
export function linkId(source: string, target: string): string {
  return `${source}->${target}`;
}
