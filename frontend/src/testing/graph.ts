import { screen, waitFor, within } from "@testing-library/react";
import { expect } from "vitest";

/** Finds the canvas of the graph with the label and waits until the graph is laid out and shown. */
export async function findLaidOutGraph(label: string): Promise<HTMLElement> {
  const graph = await screen.findByRole("region", { name: label });
  await waitFor(() => {
    expect(graph).toHaveAttribute("aria-busy", "false");
  });
  return graph;
}

/** The node around the link with the label, unique in the graph: a click on it, outside the link, picks the node. */
export function graphNode(graph: HTMLElement, label: string): HTMLElement {
  const node = within(graph).getByRole("link", { name: label }).closest<HTMLElement>(".react-flow__node");
  if (node === null) {
    throw new Error(`The link ${label} is not in a node`);
  }
  return node;
}
