import { AwaitedDataStatus } from "@/components/awaited-data-status";
import { useWatchedInstance } from "@/entities/metrics/metrics-context";
import { LoadView } from "@/features/load/components/load-view";
import { useRoleLoad } from "@/features/load/hooks/use-role-load";
import type { Role } from "@/protocol.gen";

/**
 * The load of the role over its instances in the registry, whatever code they run. The names of the operations lead to
 * the manifest of the hash, the one the other tabs show.
 */
export function RoleLoadView({ role, hash }: { role: Role | undefined; hash: string | null }) {
  const liveIds = role?.manifests.flatMap(({ instances }) => instances.map(({ id }) => id)) ?? [];
  const { load, instanceCount, history } = useRoleLoad(liveIds);
  return (
    <>
      {liveIds.map((id) => (
        <WatchedInstance key={id} instanceId={id} />
      ))}
      <AwaitedDataStatus
        isAwaited={role !== undefined && load === null}
        waiting="Waiting for the load…"
        silence="The role reports no load."
      />
      <LoadView load={load} history={history} hash={hash} instanceCount={instanceCount} />
    </>
  );
}

/**
 * Watches an instance with the window while it is in the role. A component of its own per instance, so an instance
 * that comes or goes does not watch the others again and request their windows.
 */
function WatchedInstance({ instanceId }: { instanceId: string }) {
  useWatchedInstance(instanceId, { window: true });
  return null;
}
