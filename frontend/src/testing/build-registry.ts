import type { RoleManifest } from "@/protocol.gen";

/** The manifest of a role with its instances, connected five and a half minutes ago. */
export function buildRoleManifest(hash: string, instanceIds: readonly string[]): RoleManifest {
  const connectedAt = new Date(Date.now() - 5.5 * 60_000).toISOString();
  return { hash, instances: instanceIds.map((id) => ({ id, connected_at: connectedAt })) };
}
