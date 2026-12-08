import { getViewportForBounds, type Viewport } from "@xyflow/react";

import type { Size } from "@/components/graph/layout";

/** The room left around the graph on each side, in pixels of the screen. */
export const FIT_PADDING = 24;

/** A graph is not shown smaller than this, as React Flow does not zoom out further by default. */
export const MIN_ZOOM = 0.5;

/** A graph is never zoomed in, so its text keeps the size of the text of the page. */
export const MAX_ZOOM = 1;

/** The canvas keeps room for the zoom buttons, which React Flow sizes in pixels, however small the graph is. */
const MIN_HEIGHT = 128;

/** The height of the canvas and the viewport that shows the whole graph in it. */
export interface Fit {
  readonly height: number;
  readonly viewport: Viewport;
}

/**
 * Fits the graph, laid out from the origin, into the width of the canvas and a height of at most `maxHeight`, and
 * sizes the canvas after the graph: a small graph gets a low canvas instead of an empty one. The viewport is the one
 * React Flow fits the graph with, so the zoom button shows it the same way.
 */
export function fitGraph(graph: Size, width: number, maxHeight: number): Fit {
  const bounds = { x: 0, y: 0, ...graph };
  const { zoom } = getViewportForBounds(bounds, width, maxHeight, MIN_ZOOM, MAX_ZOOM, FIT_PADDING);
  const height = Math.min(Math.max(graph.height * zoom + 2 * FIT_PADDING, MIN_HEIGHT), maxHeight);
  return { height, viewport: getViewportForBounds(bounds, width, height, MIN_ZOOM, MAX_ZOOM, FIT_PADDING) };
}
