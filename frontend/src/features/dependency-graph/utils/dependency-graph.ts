import type { Link } from "@/components/graph/graph";
import type { Graph } from "@/components/graph/walk";
import { dependencyNodeId } from "@/entities/manifest/utils/manifest-node";
import type { Argument, Dependency, Effect, Manifest } from "@/protocol.gen";

/** A node of the DI graph: an effect or a dependency. */
export type DependencyGraphNode =
  | { readonly kind: "effect"; readonly id: string; readonly effect: Effect }
  | { readonly kind: "dependency"; readonly id: string; readonly dependency: Dependency };

/**
 * The DI of the role: every effect and every dependency, those nobody gets as well. A dependency leads to the effects
 * and the factories that get it, as values flow.
 */
export function buildDependencyGraph(manifest: Manifest): Graph<DependencyGraphNode> {
  const effects = manifest.effects.map((effect) => ({
    kind: "effect" as const,
    id: effectNodeId(effect.name),
    effect,
  }));
  const dependencies = manifest.dependencies.map((dependency) => ({
    kind: "dependency" as const,
    id: dependencyNodeId(dependency.name),
    dependency,
  }));
  return {
    nodes: [...effects, ...dependencies],
    links: [
      ...effects.flatMap(({ id, effect }) => argumentLinks(id, effect.handler.arguments)),
      ...dependencies.flatMap(({ id, dependency }) => argumentLinks(id, dependency.factory?.arguments ?? [])),
    ],
  };
}

/** The links from the dependencies the arguments get to the node that gets them, one for each dependency. */
function argumentLinks(consumer: string, args: readonly Argument[]): Link[] {
  const dependencies = new Set(args.map(({ dependency }) => dependency));
  return [...dependencies].map((dependency) => ({ source: dependencyNodeId(dependency), target: consumer }));
}

function effectNodeId(name: string): string {
  return `effect:${name}`;
}
