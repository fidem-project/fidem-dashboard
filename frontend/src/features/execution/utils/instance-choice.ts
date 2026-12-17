import type { Instance, Role } from "@/protocol.gen";

/** The instances of the role that run the code of the manifest and allow the execution. */
export function executableInstances(role: Role | undefined, hash: string): readonly Instance[] {
  const instances = role?.manifests.find((manifest) => manifest.hash === hash)?.instances ?? [];
  return instances.filter((instance) => instance.allow_execute);
}

/** The chosen instance, a random one for `null`. `undefined` when there is none to run on. */
export function pickInstance(instances: readonly Instance[], chosenId: string | null): Instance | undefined {
  return chosenId === null
    ? instances[Math.floor(Math.random() * instances.length)]
    : instances.find(({ id }) => id === chosenId);
}
