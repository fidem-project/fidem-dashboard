import {
  Background,
  Controls,
  type Edge,
  MarkerType,
  type NodeMouseHandler,
  type NodeTypes,
  type OnNodesChange,
  ReactFlow,
  ReactFlowProvider,
  useNodesInitialized,
  useNodesState,
  useReactFlow,
  useReactFlowStoreApi,
} from "@xyflow/react";
import "@xyflow/react/style.css";
import { cn } from "cn";
import { useEffect, useEffectEvent, useState } from "react";

import type { GraphNode } from "@/components/graph/graph";
import { type GraphFlowNode, GraphNodeView } from "@/components/graph/graph-node-view";
import { type Link, layOut, linkId, type Position } from "@/components/graph/layout";

interface LayeredGraphProps {
  readonly label: string;
  readonly nodes: readonly GraphNode[];
  readonly links: readonly Link[];
  /** The nodes the reader looks at, the rest and their links are dimmed; `null` dims nothing. */
  readonly highlighted: ReadonlySet<string> | null;
  /** Reports the picked node, `null` when the pick is dropped. */
  readonly onSelect: (id: string | null) => void;
}

const nodeTypes = { graph: GraphNodeView } satisfies NodeTypes;

const FIT_VIEW_OPTIONS = { padding: 24 } as const;

/**
 * A graph laid out in layers from left to right. ELK needs the sizes of the nodes, so React Flow first measures them
 * unseen, and the graph shows once the layout is ready. The nodes and their links are taken once: a graph of other
 * nodes is another graph, with a key of its own.
 */
export function LayeredGraph(props: LayeredGraphProps) {
  return (
    <ReactFlowProvider>
      <LayeredFlow {...props} />
    </ReactFlowProvider>
  );
}

/**
 * React Flow keeps the nodes in state with their measured sizes and the selection. The dimming is added on render:
 * a copy of a node keeps its sizes.
 */
function LayeredFlow({ label, nodes, links, highlighted, onSelect }: LayeredGraphProps) {
  const [flowNodes, setFlowNodes, applyNodeChanges] = useNodesState(nodes.map(toFlowNode));
  const [laidOut, setLaidOut] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const initialized = useNodesInitialized();
  const { getNodes, fitView } = useReactFlow<GraphFlowNode>();
  const { optionsStore } = useReactFlowStoreApi<GraphFlowNode>();

  const startLayout = useEffectEvent(() =>
    layOut(
      getNodes().map(({ id, measured }) => ({ id, width: measured?.width ?? 0, height: measured?.height ?? 0 })),
      links,
    ),
  );
  const showLayout = useEffectEvent((positions: ReadonlyMap<string, Position>) => {
    setFlowNodes((current) => current.map((node) => ({ ...node, position: positions.get(node.id) ?? node.position })));
    setLaidOut(true);
    void fitView(FIT_VIEW_OPTIONS);
  });

  useEffect(() => {
    if (!initialized || laidOut) {
      return;
    }
    let ignore = false;
    startLayout().then(
      (positions) => {
        if (!ignore) showLayout(positions);
      },
      (reason: unknown) => {
        if (!ignore) setError(new Error("ELK failed to lay out the graph", { cause: reason }));
      },
    );
    return () => {
      ignore = true;
    };
  }, [initialized, laidOut]);

  if (error !== null) {
    throw error;
  }

  // React Flow selects on a click, on Enter and on Space, and unselects on Escape and on a click on the pane.
  const handleNodesChange: OnNodesChange<GraphFlowNode> = (changes) => {
    applyNodeChanges(changes);
    const selections = changes.getByType("select");
    const picked = selections.find((change) => change.selected);
    if (picked !== undefined) {
      onSelect(picked.id);
    } else if (selections.length > 0) {
      onSelect(null);
    }
  };

  // React Flow keeps a picked node selected on another click, the graph drops the pick.
  const handleNodeClick: NodeMouseHandler<GraphFlowNode> = (_event, clicked) => {
    if (clicked.selected === true) {
      // Unselected through the store, the change reaches `handleNodesChange` as any other.
      optionsStore.getState().unselectNodesAndEdges({ nodes: [clicked] });
    }
  };

  const isDimmed = (id: string) => highlighted !== null && !highlighted.has(id);
  return (
    <section aria-label={label} aria-busy={!laidOut} className="h-[70vh] min-h-96 rounded-lg border">
      <div inert={!laidOut} className={cn("size-full", !laidOut && "invisible")}>
        <ReactFlow
          nodes={flowNodes.map((node) => ({ ...node, data: { ...node.data, dimmed: isDimmed(node.id) } }))}
          edges={links.map((link) => toFlowEdge(link, isDimmed(link.source) || isDimmed(link.target)))}
          nodeTypes={nodeTypes}
          onNodesChange={handleNodesChange}
          onNodeClick={handleNodeClick}
          nodesDraggable={false}
          nodesConnectable={false}
          deleteKeyCode={null}
        >
          <Controls showInteractive={false} />
          <Background />
        </ReactFlow>
      </div>
    </section>
  );
}

function toFlowNode(node: GraphNode): GraphFlowNode {
  return {
    id: node.id,
    type: "graph",
    data: { node, dimmed: false },
    position: { x: 0, y: 0 },
    selectable: node.selectable,
    draggable: false,
    connectable: false,
  };
}

function toFlowEdge({ source, target }: Link, dimmed: boolean): Edge {
  return {
    id: linkId(source, target),
    source,
    target,
    markerEnd: { type: MarkerType.ArrowClosed },
    className: cn("transition-opacity", dimmed && "opacity-20"),
    selectable: false,
    focusable: false,
  };
}
