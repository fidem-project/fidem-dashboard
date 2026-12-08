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
import { FIT_PADDING, fitGraph, MAX_ZOOM, MIN_ZOOM } from "@/components/graph/fit";
import { type Layout, type Link, layOut, linkId } from "@/components/graph/layout";

interface LayeredGraphProps {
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

const nodeTypes = { graph: GraphNodeView } satisfies NodeTypes;

// The zoom button fits the graph as it is first shown.
const FIT_VIEW_OPTIONS = { padding: FIT_PADDING, minZoom: MIN_ZOOM, maxZoom: MAX_ZOOM } as const;

/** The canvas is at most this share of the height of the window, so the page around it stays in sight. */
const MAX_HEIGHT_SHARE = 0.7;

/**
 * A graph laid out in layers from left to right. ELK needs the sizes of the nodes, so React Flow first measures them
 * unseen, and the graph shows once the layout is ready, on a canvas as high as the graph needs. The layout belongs to
 * its nodes and links, so other ones start the graph afresh.
 */
export function LayeredGraph(props: LayeredGraphProps) {
  const { nodes, links, current } = props;
  return (
    <ReactFlowProvider>
      <LayeredFlow key={JSON.stringify([nodes, links, current])} {...props} />
    </ReactFlowProvider>
  );
}

/**
 * React Flow keeps the nodes in state with their measured sizes and the selection. The dimming is added on render:
 * a copy of a node keeps its sizes.
 */
function LayeredFlow({ label, nodes, links, highlighted, onSelect, current }: LayeredGraphProps) {
  const [flowNodes, setFlowNodes, applyNodeChanges] = useNodesState(
    nodes.map((node) => toFlowNode(node, node.id === current)),
  );
  // The height of the canvas, known once the graph is laid out.
  const [height, setHeight] = useState<number | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const initialized = useNodesInitialized();
  const { getNodes, setViewport } = useReactFlow<GraphFlowNode>();
  const { optionsStore, viewportStore } = useReactFlowStoreApi<GraphFlowNode>();
  const laidOut = height !== null;

  const startLayout = useEffectEvent(() =>
    layOut(
      getNodes().map(({ id, measured }) => ({ id, width: measured?.width ?? 0, height: measured?.height ?? 0 })),
      links,
    ),
  );
  // React Flow's own fit would read the height of the canvas before the canvas takes the height of the graph, so the
  // graph computes the viewport itself: the width of the canvas does not change with its height.
  const showLayout = useEffectEvent(({ positions, size }: Layout) => {
    setFlowNodes((shown) => shown.map((node) => ({ ...node, position: positions.get(node.id) ?? node.position })));
    const fit = fitGraph(size, viewportStore.getState().width, window.innerHeight * MAX_HEIGHT_SHARE);
    setHeight(fit.height);
    void setViewport(fit.viewport);
  });

  useEffect(() => {
    if (!initialized || laidOut) {
      return;
    }
    let ignore = false;
    startLayout().then(
      (layout) => {
        if (!ignore) showLayout(layout);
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
      onSelect?.(picked.id);
    } else if (selections.length > 0) {
      onSelect?.(null);
    }
  };

  // React Flow keeps a picked node selected on another click, the graph drops the pick.
  const handleNodeClick: NodeMouseHandler<GraphFlowNode> = (_event, clicked) => {
    if (clicked.selected === true) {
      // Unselected through the store, the change reaches `handleNodesChange` as any other.
      optionsStore.getState().unselectNodesAndEdges({ nodes: [clicked] });
    }
  };

  const isDimmed = (id: string) => highlighted !== undefined && !highlighted.has(id);
  // The height comes from the layout, a computed value the classes cannot hold. Until then the unseen canvas only
  // measures the nodes and keeps the lowest height of a graph.
  return (
    <section
      aria-label={label}
      aria-busy={!laidOut}
      className="h-32 rounded-lg border"
      style={laidOut ? { height } : undefined}
    >
      <div inert={!laidOut} className={cn("size-full", !laidOut && "invisible")}>
        <ReactFlow
          nodes={flowNodes.map((node) => ({ ...node, data: { ...node.data, dimmed: isDimmed(node.id) } }))}
          edges={links.map((link) => toFlowEdge(link, isDimmed(link.source) || isDimmed(link.target)))}
          nodeTypes={nodeTypes}
          onNodesChange={handleNodesChange}
          onNodeClick={handleNodeClick}
          elementsSelectable={onSelect !== undefined}
          nodesDraggable={false}
          nodesConnectable={false}
          deleteKeyCode={null}
          minZoom={MIN_ZOOM}
        >
          <Controls showInteractive={false} fitViewOptions={FIT_VIEW_OPTIONS} />
          <Background />
        </ReactFlow>
      </div>
    </section>
  );
}

function toFlowNode(node: GraphNode, current: boolean): GraphFlowNode {
  return {
    id: node.id,
    type: "graph",
    data: { node, dimmed: false, current },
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
