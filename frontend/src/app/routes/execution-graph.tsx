import { useRoleOutlet } from "@/app/routes/role-outlet";
import { ExecutionGraph } from "@/features/execution-graph/components/execution-graph";

export function ExecutionGraphRoute() {
  const { manifest, hash } = useRoleOutlet();
  // The pick belongs to one manifest, so another one starts the graph afresh.
  return <ExecutionGraph key={hash} manifest={manifest} />;
}
