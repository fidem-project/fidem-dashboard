import { withRunOrder } from "@/components/graph/graph";
import { type Graph, leadingTo, subgraph } from "@/components/graph/walk";
import { argumentLinks } from "@/entities/manifest/utils/argument-links";
import { dependencyNodeId, middlewareNodeId } from "@/entities/manifest/utils/manifest-node";
import type { Dependency, Effect, Manifest } from "@/protocol.gen";

/** A node of the graphs of dependencies: an effect, a dependency, or a middleware an effect runs. */
export type DependencyGraphNode =
  | { readonly kind: "effect"; readonly id: string; readonly effect: Effect }
  | { readonly kind: "dependency"; readonly id: string; readonly dependency: Dependency }
  | { readonly kind: "middleware"; readonly id: string; readonly name: string };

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
      ...effects.flatMap(({ id, effect }) => argumentLinks(id, effect.handler.arguments, dependencyNodeId)),
      ...dependencies.flatMap(({ id, dependency }) =>
        argumentLinks(id, dependency.factory?.arguments ?? [], dependencyNodeId),
      ),
    ],
  };
}

/**
 * The graph of the handler of an effect: every dependency it gets, through the factories, and the middlewares that run
 * before it, from the outer one, linked dashed in their order.
 */
export function buildEffectGraph(manifest: Manifest, effect: Effect): Graph<DependencyGraphNode> {
  const id = effectNodeId(effect.name);
  const dependencies = buildDependencyGraph(manifest);
  const { nodes, links } = subgraph(dependencies, leadingTo(dependencies, id));
  const middlewares = effect.middlewares.map((name) => ({
    kind: "middleware" as const,
    id: middlewareNodeId(name),
    name,
  }));
  return {
    nodes: [...middlewares, ...nodes],
    links: withRunOrder(links, [...middlewares.map((middleware) => middleware.id), id]),
  };
}

export function effectNodeId(name: string): string {
  return `effect:${name}`;
}
