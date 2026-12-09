import type { RoleRef } from "@/config/paths";
import type { Registry, Role } from "@/protocol.gen";

/** The role in the snapshot, `undefined` when no instance of it is connected. */
export function findRole(registry: Registry, { app, version, role }: RoleRef): Role | undefined {
  return registry.applications
    .find((application) => application.name === app)
    ?.versions.find((candidate) => candidate.version === version)
    ?.roles.find((candidate) => candidate.name === role);
}

/** The hash with the most instances: the manifest a role page shows unless the user picks another. */
export function defaultManifestHash(role: Role): string | undefined {
  return role.manifests[0]?.hash;
}

/** The hashes of every manifest in the snapshot, walked lazily: a reader may stop early or not read at all. */
export function* runningHashes(registry: Registry): Generator<string> {
  for (const application of registry.applications) {
    for (const version of application.versions) {
      for (const role of version.roles) {
        for (const manifest of role.manifests) {
          yield manifest.hash;
        }
      }
    }
  }
}

/** The hash of the manifest the instance runs, `undefined` when the instance is not connected in the role. */
export function instanceHash(role: Role, instanceId: string): string | undefined {
  return role.manifests.find((manifest) => manifest.instances.some((instance) => instance.id === instanceId))?.hash;
}
