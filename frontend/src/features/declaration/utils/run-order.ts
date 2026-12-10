import type { GraphNode, NodeTone } from "@/components/graph/graph";
import type { ManifestLinks } from "@/entities/manifest/hooks/manifest-links";
import { findByName } from "@/entities/manifest/utils/find-by-name";
import { dependencyNode } from "@/entities/manifest/utils/manifest-node";
import { catalogEntryTo } from "@/entities/manifest/utils/manifest-to";
import type { Dependency, Effect, Manifest, Query } from "@/protocol.gen";

/** What the engine runs for a message: a command, a query and an event handler share it. */
export type MessageHandlerFields = Pick<Query, "handler" | "middlewares" | "guards" | "inputs">;

/**
 * What runs for a message, in order: the inputs, which the engine checks before the guards, the guards, the
 * middlewares from the outer one and the handler.
 */
export function messageRunOrder(handler: MessageHandlerFields, label: string, links: ManifestLinks): GraphNode[] {
  return [
    ...handler.inputs.map((name) => catalogNode("input", "lime", name, links)),
    ...handler.guards.map((name) => catalogNode("guard", "orange", name, links)),
    ...handler.middlewares.map((name) => catalogNode("message-middleware", "teal", name, links)),
    handlerNode(label),
  ];
}

/**
 * What runs for an effect, in order: the middlewares from the outer one, as they run before the dependencies are
 * created, the dependencies and the handler.
 */
export function effectRunOrder(effect: Effect, manifest: Manifest, links: ManifestLinks): GraphNode[] {
  return [
    ...effect.middlewares.map((name) => catalogNode("effect-middleware", "teal", name, links)),
    ...createdDependencies(effect, manifest).map((dependency) => dependencyNode(dependency, links)),
    handlerNode(effect.name),
  ];
}

/**
 * The dependencies the handler of the effect gets, through the factories as well, each after those its factory gets:
 * the arguments depth first, in the order of the parameters, and a shared one at its first place. The manifest does
 * not tell the order fidem creates them in, and this one agrees with it. A builtin has no factory and nothing creates
 * it, so it is left out.
 */
function createdDependencies(effect: Effect, manifest: Manifest): Dependency[] {
  // A dependency is seen before its factory is visited, so a cycle, which fidem rejects, cannot loop.
  const seen = new Set<string>();
  const created: Dependency[] = [];
  const visit = (name: string) => {
    if (seen.has(name)) {
      return;
    }
    seen.add(name);
    const dependency = findByName(manifest.dependencies, name);
    if (dependency?.factory == null) {
      return;
    }
    for (const argument of dependency.factory.arguments) {
      visit(argument.dependency);
    }
    created.push(dependency);
  };
  for (const argument of effect.handler.arguments) {
    visit(argument.dependency);
  }
  return created;
}

/** An input, a guard or a middleware, its kind in words, linked to its entry in the catalog. */
function catalogNode(
  kind: "input" | "guard" | "message-middleware" | "effect-middleware",
  tone: NodeTone,
  name: string,
  links: ManifestLinks,
): GraphNode {
  return {
    id: `${kind}:${name}`,
    kind: kind.replace("-", " "),
    tone,
    label: name,
    link: catalogEntryTo(links, kind, name),
  };
}

/** The handler is on the page, so it has no link. */
function handlerNode(label: string): GraphNode {
  return { id: "handler", kind: "handler", tone: "violet", label };
}
