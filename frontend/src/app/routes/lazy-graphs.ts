import { lazy } from "react";

// React Flow and ELK are the largest part of the app, and only the graphs need them, so the graphs load lazily. The
// loaders are exported for the tests, which wait for a graph a navigation suspends on.

export async function loadExecutionGraph() {
  return await import("@/features/execution-graph/components/execution-graph");
}

export async function loadLocalExecutionGraph() {
  return await import("@/features/execution-graph/components/local-execution-graph");
}

export const ExecutionGraph = lazy(async () => ({ default: (await loadExecutionGraph()).ExecutionGraph }));

export const LocalExecutionGraph = lazy(async () => ({
  default: (await loadLocalExecutionGraph()).LocalExecutionGraph,
}));
