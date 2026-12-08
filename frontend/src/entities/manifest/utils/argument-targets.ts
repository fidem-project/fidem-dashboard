import type { EntryKind } from "@/entities/manifest/utils/anchor";
import type { Manifest } from "@/protocol.gen";

/**
 * What the arguments of a function bind to by name. A name without an entry, as the builtin `message`, is not linked.
 */
export type ArgumentTargets = ReadonlyMap<string, EntryKind>;

/** The targets of a factory or an effect handler. */
export function dependencyTargets(manifest: Manifest): ArgumentTargets {
  return new Map(manifest.dependencies.map((dependency) => [dependency.name, "dependency"]));
}

/** The targets of a guard, a message middleware or a message handler. */
export function guardTargets(manifest: Manifest): ArgumentTargets {
  return new Map([
    ...manifest.guards.map((guard) => [guard.name, "guard"] as const),
    ...manifest.inputs.map((input) => [input.name, "input"] as const),
  ]);
}
