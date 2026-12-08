import { ExecutionGraph } from "@/app/routes/lazy-graphs";
import { useRoleOutlet } from "@/app/routes/role-outlet";
import { GraphSuspense } from "@/components/graph/graph-suspense";

export function ExecutionGraphRoute() {
  const { manifest, hash } = useRoleOutlet();
  // The pick belongs to one manifest, so another one starts the graph afresh.
  return (
    <GraphSuspense>
      <ExecutionGraph key={hash} manifest={manifest} />
    </GraphSuspense>
  );
}
