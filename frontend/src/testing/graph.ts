import { screen, waitFor } from "@testing-library/react";
import { expect } from "vitest";

import { loadLayeredGraph } from "@/components/graph/load-layered-graph";

/** Finds the canvas of the graph with the label and waits until the graph is laid out and shown. */
export async function findLaidOutGraph(label: string): Promise<HTMLElement> {
  // The first graph of a test file waits for the chunk of the canvas, which on a slow machine takes longer than
  // the second a query waits: the chunk is loaded first, so the query waits only for the render.
  await loadLayeredGraph();
  const graph = await screen.findByRole("region", { name: label });
  await waitFor(() => {
    expect(graph).toHaveAttribute("aria-busy", "false");
  });
  return graph;
}

/** The nodes of the graph, each with its kind and label. */
function graphNodes(graph: HTMLElement): HTMLElement[] {
  return [...graph.querySelectorAll<HTMLElement>(".react-flow__node")];
}

/** The label of the node: a link to its page, or plain text when it has none. */
function nodeLabel(node: HTMLElement): string {
  return node.querySelectorAll("p")[1]?.firstElementChild?.textContent ?? "";
}

/** The labels of the nodes of the graph, in the order of the nodes. */
export function nodeLabels(graph: HTMLElement): string[] {
  return graphNodes(graph).map(nodeLabel);
}

/** The node with the label, unique in the graph: a click on it, outside the link, picks the node. */
export function graphNode(graph: HTMLElement, label: string): HTMLElement {
  const [node, ...others] = graphNodes(graph).filter((candidate) => nodeLabel(candidate) === label);
  if (node === undefined || others.length > 0) {
    throw new Error(`The graph has no single node ${label}`);
  }
  return node;
}

export function isDimmed(graph: HTMLElement, label: string): boolean {
  return graphNode(graph, label).querySelector("[data-dimmed]")?.getAttribute("data-dimmed") === "true";
}

/** The links of the graph as screen readers name them: `a → b`. */
export function graphLinks(graph: HTMLElement): string[] {
  return [...graph.querySelectorAll(".react-flow__edge")].map((edge) => edge.getAttribute("aria-label") ?? "");
}
