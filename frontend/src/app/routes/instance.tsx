import { Outlet, useParams } from "react-router";

import { type InstanceLayoutContext, type InstanceRouteContext, useInstanceRoute } from "@/app/routes/instance-outlet";
import { manifestSearch, type RoleRef } from "@/config/paths";
import { ManifestLinksContext } from "@/entities/manifest/hooks/manifest-links";
import { RegistryConnecting } from "@/entities/registry/components/registry-connecting";
import { useRegistry } from "@/entities/registry/registry-context";
import { findInstance, findRole } from "@/entities/registry/registry-tree";
import { InstanceHeading } from "@/features/instance/components/instance-heading";
import { InstanceStatus } from "@/features/instance/components/instance-status";
import { InstanceTabs } from "@/features/instance/components/instance-tabs";
import { useLastHash } from "@/features/instance/hooks/use-last-hash";
import { useRoleRef } from "@/hooks/use-role-ref";

/**
 * The route of an instance: finds the instance in the registry and remembers the manifest it runs while its tabs and
 * the pages of its operations change.
 *
 * The router keeps the route mounted when only the instance in the path changes, so the key starts each instance
 * afresh: the remembered hash and the data of the pages belong to one instance.
 */
export function InstanceRoute() {
  const roleRef = useRoleRef();
  const instanceId = useInstanceId();
  return <InstanceLookup key={JSON.stringify([roleRef, instanceId])} roleRef={roleRef} instanceId={instanceId} />;
}

/** The instance is looked up in the role of the address only, as the heading shows it. */
function InstanceLookup({ roleRef, instanceId }: { roleRef: RoleRef; instanceId: string }) {
  const { snapshot } = useRegistry();
  const role = snapshot === null ? undefined : findRole(snapshot.registry, roleRef);
  const found = role === undefined ? undefined : findInstance(role, instanceId);
  const hash = useLastHash(found?.hash);
  const instance = snapshot === null ? undefined : (found?.instance ?? null);
  return (
    <ManifestLinksContext value={{ role: roleRef, search: hash === null ? "" : manifestSearch(hash) }}>
      <Outlet context={{ roleRef, instanceId, instance, hash } satisfies InstanceRouteContext} />
    </ManifestLinksContext>
  );
}

/** The layout of the tabs of an instance: the heading, the tabs and whether the instance is connected. */
export function InstanceTabsLayout() {
  const { roleRef, instanceId, instance, hash } = useInstanceRoute();
  const isConnected = instance != null;
  return (
    <div className="flex flex-col gap-6">
      <InstanceHeading roleRef={roleRef} instanceId={instanceId} />
      <InstanceTabs roleRef={roleRef} instanceId={instanceId} />
      {instance === undefined ? (
        <RegistryConnecting />
      ) : (
        <>
          <InstanceStatus isConnected={isConnected} />
          <Outlet context={{ instanceId, isConnected, hash } satisfies InstanceLayoutContext} />
        </>
      )}
    </div>
  );
}

function useInstanceId(): string {
  const { instance } = useParams();
  if (instance === undefined) {
    throw new Error("InstanceRoute must be rendered by the route of an instance");
  }
  return instance;
}
