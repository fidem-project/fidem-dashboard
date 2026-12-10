import { useParams } from "react-router";

import { manifestSearch, type RoleRef } from "@/config/paths";
import { ManifestLinksContext } from "@/entities/manifest/hooks/manifest-links";
import { instanceLoad, loadHistory } from "@/entities/metrics/instance-load";
import { useInstanceMetrics } from "@/entities/metrics/metrics-context";
import { RegistryConnecting } from "@/entities/registry/components/registry-connecting";
import { useRegistry } from "@/entities/registry/registry-context";
import { findRole, instanceHash } from "@/entities/registry/registry-tree";
import { InstanceHeading } from "@/features/instance-load/components/instance-heading";
import { InstanceLoadView } from "@/features/instance-load/components/instance-load-view";
import { InstanceStatus } from "@/features/instance-load/components/instance-status";
import { useHasElapsed } from "@/features/instance-load/hooks/use-has-elapsed";
import { useLastHash } from "@/features/instance-load/hooks/use-last-hash";
import { useRoleRef } from "@/hooks/use-role-ref";

/** An agent sends a snapshot every second: one that sends none this long after the page opens has no metrics. */
const NO_LOAD_TIMEOUT_MS = 5_000;

/**
 * The page of an instance: its load over the last seconds and over the history.
 *
 * The router keeps the page mounted when only the instance in the path changes, so the key starts each instance
 * afresh: the metrics, the remembered hash and the timeout belong to one instance.
 */
export function InstanceRoute() {
  const roleRef = useRoleRef();
  const instanceId = useInstanceId();
  return <InstancePage key={JSON.stringify([roleRef, instanceId])} roleRef={roleRef} instanceId={instanceId} />;
}

/** The instance is looked up in the role of the address only, as the heading shows it. */
function InstancePage({ roleRef, instanceId }: { roleRef: RoleRef; instanceId: string }) {
  const { snapshot } = useRegistry();
  const role = snapshot === null ? undefined : findRole(snapshot.registry, roleRef);
  const runningHash = role === undefined ? undefined : instanceHash(role, instanceId);
  const hash = useLastHash(runningHash);
  const series = useInstanceMetrics(instanceId, { window: true });
  const load = instanceLoad(series);
  const hasWaited = useHasElapsed(NO_LOAD_TIMEOUT_MS);
  const isConnected = runningHash !== undefined;
  return (
    <ManifestLinksContext value={{ role: roleRef, search: hash === null ? "" : manifestSearch(hash) }}>
      <div className="flex flex-col gap-6">
        <InstanceHeading roleRef={roleRef} instanceId={instanceId} />
        {snapshot === null ? (
          <RegistryConnecting />
        ) : (
          <>
            <InstanceStatus isConnected={isConnected} reportsNoLoad={load === null && hasWaited} />
            {load !== null && <InstanceLoadView load={load} history={loadHistory(series)} hash={hash} />}
            {load === null && isConnected && !hasWaited && (
              <p className="text-muted-foreground">Waiting for the load…</p>
            )}
          </>
        )}
      </div>
    </ManifestLinksContext>
  );
}

function useInstanceId(): string {
  const { instance } = useParams();
  if (instance === undefined) {
    throw new Error("InstanceRoute must be rendered by the route of an instance");
  }
  return instance;
}
