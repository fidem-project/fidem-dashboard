import { useRoleOutlet } from "@/app/routes/role-outlet";
import { DependencyGraph } from "@/features/dependency-graph/components/dependency-graph";

export function DependencyGraphRoute() {
  const { manifest, hash } = useRoleOutlet();
  // The pick belongs to one manifest, so another one starts the graph afresh.
  return <DependencyGraph key={hash} manifest={manifest} />;
}
