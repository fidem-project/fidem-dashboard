import type { Registry, RoleManifest } from "@/protocol.gen";

/** The catalog of the role `web` of `wallets` 1.4.0, which `registryOfWeb` runs. */
export const WEB_PATH = "/apps/wallets/1.4.0/web";

/** The manifest of a role with its instances, connected five and a half minutes ago by default. */
export function buildRoleManifest(
  hash: string,
  instanceIds: readonly string[],
  {
    allowExecute = false,
    connectedAt = new Date(Date.now() - 5.5 * 60_000).toISOString(),
  }: { allowExecute?: boolean; connectedAt?: string } = {},
): RoleManifest {
  return { hash, instances: instanceIds.map((id) => ({ id, connected_at: connectedAt, allow_execute: allowExecute })) };
}

/** The manifest of the role with as many instances as given. */
export function runs(hash: string, instanceCount: number): RoleManifest {
  const ids = Array.from({ length: instanceCount }, (_, index) => `web-${index.toString()}:${hash.slice(0, 4)}`);
  return buildRoleManifest(hash, ids);
}

/** `wallets` 1.4.0 with the role `web` running the manifests, the snapshot is empty without them. */
export function registryOfWeb(...manifests: RoleManifest[]): Registry {
  if (manifests.length === 0) {
    return { applications: [] };
  }
  return {
    applications: [{ name: "wallets", versions: [{ version: "1.4.0", roles: [{ name: "web", manifests }] }] }],
  };
}
