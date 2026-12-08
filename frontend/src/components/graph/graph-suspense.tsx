import { type ReactNode, Suspense } from "react";

/** The place of a graph while React Flow and ELK load: they come in their own chunk, after the page. */
export function GraphSuspense({ children }: { children: ReactNode }) {
  return <Suspense fallback={<p className="text-muted-foreground">Loading the graph…</p>}>{children}</Suspense>;
}
