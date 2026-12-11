import { Outlet, useParams } from "react-router";

import { type InstanceLayoutContext } from "@/app/routes/instance-outlet";
import { manifestSearch, type RoleRef } from "@/config/paths";
import { ManifestLinksContext } from "@/entities/manifest/hooks/manifest-links";
import { RegistryConnecting } from "@/entities/registry/components/registry-connecting";
import { useRegistry } from "@/entities/registry/registry-context";
import { findRole, instanceHash } from "@/entities/registry/registry-tree";
import { InstanceHeading } from "@/features/instance/components/instance-heading";
import { InstanceStatus } from "@/features/instance/components/instance-status";
import { InstanceTabs } from "@/features/instance/components/instance-tabs";
import { useLastHash } from "@/features/instance/hooks/use-last-hash";
import { useRoleRef } from "@/hooks/use-role-ref";

/**
 * The layout of the tabs of an instance: the heading, the tabs, whether the instance is connected and the manifest it
 * runs, remembered while the tabs change.
 *
 * The router keeps the layout mounted when only the instance in the path changes, so the key starts each instance
 * afresh: the remembered hash and the data of the tabs belong to one instance.
 */
export function InstanceLayout() {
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
  const isConnected = runningHash !== undefined;
  return (
    <ManifestLinksContext value={{ role: roleRef, search: hash === null ? "" : manifestSearch(hash) }}>
      <div className="flex flex-col gap-6">
        <InstanceHeading roleRef={roleRef} instanceId={instanceId} />
        <InstanceTabs roleRef={roleRef} instanceId={instanceId} />
        {snapshot === null ? (
          <RegistryConnecting />
        ) : (
          <>
            <InstanceStatus isConnected={isConnected} />
            <Outlet context={{ instanceId, isConnected, hash } satisfies InstanceLayoutContext} />
          </>
        )}
      </div>
    </ManifestLinksContext>
  );
}

function useInstanceId(): string {
  const { instance } = useParams();
  if (instance === undefined) {
    throw new Error("InstanceLayout must be rendered by the route of an instance");
  }
  return instance;
}
