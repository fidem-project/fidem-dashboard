import { lazy, Suspense } from "react";

import type { GraphNode, Link } from "@/components/graph/graph";
import { loadLayeredGraph } from "@/components/graph/load-layered-graph";

export interface LayeredGraphProps {
  readonly label: string;
  readonly nodes: readonly GraphNode[];
  readonly links: readonly Link[];
  /** The nodes the reader looks at, the rest and their links are dimmed; without it nothing is dimmed. */
  readonly highlighted?: ReadonlySet<string>;
  /** Reports the picked node, `null` when the pick is dropped. Without it no node can be picked. */
  readonly onSelect?: (id: string | null) => void;
  /** The node of the page the graph is on, marked as the page in the graph. */
  readonly current?: string;
}

const LayeredGraphCanvas = lazy(async () => ({ default: (await loadLayeredGraph()).LayeredGraphCanvas }));

/** A graph laid out in layers from left to right; the page shows before it, with its place held while it loads. */
export function LayeredGraph(props: LayeredGraphProps) {
  return (
    <Suspense fallback={<p className="text-muted-foreground">Loading the graph…</p>}>
      <LayeredGraphCanvas {...props} />
    </Suspense>
  );
}
