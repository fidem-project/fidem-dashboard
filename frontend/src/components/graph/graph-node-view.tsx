import { Handle, type Node, type NodeProps, Position } from "@xyflow/react";
import { cn } from "cn";
import type { MouseEvent } from "react";
import { Link } from "react-router";

import type { GraphNode, NodeTone } from "@/components/graph/graph";
import { Badge } from "@/components/ui/badge";

/**
 * The node of React Flow: the node of the graph, whether it is out of the part the reader looks at and whether it is
 * the node of the page the graph is on.
 */
export type GraphFlowNode = Node<
  { readonly node: GraphNode; readonly dimmed: boolean; readonly current: boolean },
  "graph"
>;

const TONES = {
  blue: "border-l-blue-500",
  violet: "border-l-violet-500",
  amber: "border-l-amber-500",
  slate: "border-l-slate-500",
  cyan: "border-l-cyan-500",
  emerald: "border-l-emerald-500",
  rose: "border-l-rose-500",
  orange: "border-l-orange-500",
  lime: "border-l-lime-500",
  teal: "border-l-teal-500",
} as const satisfies Record<NodeTone, string>;

/**
 * A node of a layered graph: its kind above the label, which leads to its page. The data attribute tells a dimmed node
 * apart for the tests, as the reader tells it by its faded color. The node of the page is ringed as a picked one, and
 * its link tells screen readers it is the current page.
 */
export function GraphNodeView({ data: { node, dimmed, current }, selected }: NodeProps<GraphFlowNode>) {
  return (
    <div
      data-dimmed={dimmed}
      className={cn(
        "bg-card text-card-foreground rounded-md border border-l-4 px-3 py-2 shadow-xs transition-opacity",
        TONES[node.tone],
        (selected || current) && "ring-ring ring-2",
        dimmed && "opacity-30",
      )}
    >
      {/* Edges attach to the handles, and nothing connects to them: they are measured, so they are hidden, not removed. */}
      <Handle type="target" position={Position.Left} isConnectable={false} className="invisible" />
      <p className="text-muted-foreground text-xs">{node.kind}</p>
      <p className="flex items-center gap-2 whitespace-nowrap">
        {node.link === undefined ? (
          <span className="font-mono text-sm">{node.label}</span>
        ) : (
          <Link
            to={node.link}
            onClick={keepSelection}
            aria-current={current ? "page" : undefined}
            className="font-mono text-sm underline-offset-4 hover:underline"
          >
            {node.label}
          </Link>
        )}
        {node.marks?.map((mark) => (
          <Badge key={mark} variant="secondary">
            {mark}
          </Badge>
        ))}
      </p>
      <Handle type="source" position={Position.Right} isConnectable={false} className="invisible" />
    </div>
  );
}

/** Following the link of a node does not pick the node. */
function keepSelection(event: MouseEvent) {
  event.stopPropagation();
}
