// React Flow and ELK are the largest part of the app, and only the canvas of a graph needs them: they load in its own
// chunk. The loader is apart from the graph for the tests, which wait for the canvas a page suspends on.

export async function loadLayeredGraph() {
  return await import("@/components/graph/layered-graph-canvas");
}
