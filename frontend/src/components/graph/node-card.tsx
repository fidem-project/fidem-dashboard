import { cn } from "cn";
import type { ComponentProps, MouseEvent } from "react";
import { Link } from "react-router";

import type { GraphNode, NodeTone } from "@/components/graph/graph";
import { Badge } from "@/components/ui/badge";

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
 * A node as a card, in a graph or in a run order: its kind above the label, which leads to its page, and its marks.
 * The link of the node of the current page tells screen readers so.
 */
export function NodeCard({
  node,
  current = false,
  onLinkClick,
  className,
  ...props
}: ComponentProps<"div"> & {
  node: GraphNode;
  current?: boolean;
  onLinkClick?: (event: MouseEvent) => void;
}) {
  return (
    <div
      className={cn(
        "bg-card text-card-foreground rounded-md border border-l-4 px-3 py-2 shadow-xs",
        TONES[node.tone],
        className,
      )}
      {...props}
    >
      <p className="text-muted-foreground text-xs">{node.kind}</p>
      <p className="flex items-center gap-2">
        {node.link === undefined ? (
          <span className="min-w-0 font-mono text-sm [overflow-wrap:anywhere]">{node.label}</span>
        ) : (
          <Link
            to={node.link}
            onClick={onLinkClick}
            aria-current={current ? "page" : undefined}
            className="min-w-0 font-mono text-sm [overflow-wrap:anywhere] underline-offset-4 hover:underline"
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
    </div>
  );
}
