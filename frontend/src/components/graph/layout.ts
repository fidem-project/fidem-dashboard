import type { ElkNode } from "elkjs/lib/elk-api";
import ELK from "elkjs/lib/elk.bundled.js";

export interface Position {
  readonly x: number;
  readonly y: number;
}

export interface Size {
  readonly width: number;
  readonly height: number;
}

export interface SizedNode extends Size {
  readonly id: string;
}

export interface Link {
  readonly source: string;
  readonly target: string;
}

/** The top left corners of the nodes and the size of the whole graph, which starts at the origin. */
export interface Layout {
  readonly positions: ReadonlyMap<string, Position>;
  readonly size: Size;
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
  // The graph is the bounds of its nodes, as React Flow fits them: the canvas adds the room around the graph itself.
  "elk.padding": "[top=0,left=0,bottom=0,right=0]",
} as const;

/** Lays the nodes out in layers from left to right along the links. */
export async function layOut(nodes: readonly SizedNode[], links: readonly Link[]): Promise<Layout> {
  // The root is typed as any node, so its size, which ELK sets, is in the result.
  const graph = await elk.layout<ElkNode>({
    id: "root",
    layoutOptions: LAYOUT_OPTIONS,
    children: nodes.map(({ id, width, height }) => ({ id, width, height })),
    edges: links.map(({ source, target }) => ({ id: linkId(source, target), sources: [source], targets: [target] })),
  });
  return {
    positions: new Map(graph.children?.map(({ id, x = 0, y = 0 }) => [id, { x, y }])),
    size: { width: graph.width ?? 0, height: graph.height ?? 0 },
  };
}

/** A graph has at most one link from a node to another, so the pair names the link. */
export function linkId(source: string, target: string): string {
  return `${source}->${target}`;
}
