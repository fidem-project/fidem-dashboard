import { lazy, Suspense } from "react";

import { useRoleOutlet } from "@/app/routes/role-outlet";

// React Flow and ELK are the largest part of the app, and only the graphs need them.
const ExecutionGraph = lazy(async () => {
  const { ExecutionGraph } = await import("@/features/execution-graph/components/execution-graph");
  return { default: ExecutionGraph };
});

export function ExecutionGraphRoute() {
  const { manifest, hash } = useRoleOutlet();
  return (
    <Suspense fallback={<p className="text-muted-foreground">Loading the graph…</p>}>
      <ExecutionGraph key={hash} manifest={manifest} />
    </Suspense>
  );
}
