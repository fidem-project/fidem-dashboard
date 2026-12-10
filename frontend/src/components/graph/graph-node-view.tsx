import { Handle, type Node, type NodeProps, Position } from "@xyflow/react";
import { cn } from "cn";
import type { MouseEvent } from "react";

import type { GraphNode } from "@/components/graph/graph";
import { NodeCard } from "@/components/graph/node-card";

/**
 * The node of React Flow: the node of the graph, whether it is out of the part the reader looks at and whether it is
 * the node of the page the graph is on.
 */
export type GraphFlowNode = Node<
  { readonly node: GraphNode; readonly dimmed: boolean; readonly current: boolean },
  "graph"
>;

/**
 * A node of a layered graph on one line, as the layout measures it. The data attribute tells a dimmed node apart for
 * the tests, as the reader tells it by its faded color. The node of the page is ringed as a picked one.
 */
export function GraphNodeView({ data: { node, dimmed, current }, selected }: NodeProps<GraphFlowNode>) {
  return (
    <>
      {/* Edges attach to the handles, and nothing connects to them: they are measured, so they are hidden, not removed. */}
      <Handle type="target" position={Position.Left} isConnectable={false} className="invisible" />
      <NodeCard
        node={node}
        current={current}
        onLinkClick={keepSelection}
        data-dimmed={dimmed}
        className={cn(
          "whitespace-nowrap transition-opacity",
          (selected || current) && "ring-ring ring-2",
          dimmed && "opacity-30",
        )}
      />
      <Handle type="source" position={Position.Right} isConnectable={false} className="invisible" />
    </>
  );
}

/** Following the link of a node does not pick the node. */
function keepSelection(event: MouseEvent) {
  event.stopPropagation();
}
