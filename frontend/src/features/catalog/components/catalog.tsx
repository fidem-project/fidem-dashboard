import type { ReactNode } from "react";
import { useLocation } from "react-router";

import { HeadedSection } from "@/components/headed-section";
import { Badge } from "@/components/ui/badge";
import type { PagedDeclaration, RoleRef } from "@/config/paths";
import { AnchorLink } from "@/features/catalog/components/anchor-link";
import {
  DeclarationEntry,
  Fact,
  FunctionFacts,
  type ArgumentTargets,
} from "@/features/catalog/components/declaration-entry";
import { PagedEntryList, type PagedEntry } from "@/features/catalog/components/paged-entry-list";
import { CatalogLinksContext } from "@/features/catalog/hooks/catalog-links";
import { useRevealAnchor } from "@/features/catalog/hooks/use-reveal-anchor";
import type { EntryKind } from "@/features/catalog/utils/anchor";
import type { Dependency, Manifest, Middleware } from "@/protocol.gen";

interface CatalogSection {
  readonly id: string;
  readonly title: string;
  readonly count: number;
  readonly content: ReactNode;
}

/** An effect middleware gets only the call and the next step, so its function binds nothing. */
const NO_TARGETS: ArgumentTargets = new Map();

/** Every declaration of the manifest by kind, with the contents aside. A kind the role does not declare is left out. */
export function Catalog({ manifest, roleRef }: { manifest: Manifest; roleRef: RoleRef }) {
  const { search } = useLocation();
  useRevealAnchor();
  const sections = buildSections(manifest).filter((section) => section.count > 0);
  if (sections.length === 0) {
    return <p className="text-muted-foreground">The manifest declares nothing.</p>;
  }
  return (
    <CatalogLinksContext value={{ role: roleRef, search }}>
      <div className="grid gap-8 lg:grid-cols-[14rem_minmax(0,1fr)]">
        <nav aria-label="Contents" className="self-start lg:sticky lg:top-6">
          <ul role="list" className="flex flex-col gap-1">
            {sections.map((section) => (
              <li key={section.id} className="flex justify-between gap-2">
                <AnchorLink id={section.id}>{section.title}</AnchorLink>
                <span className="text-muted-foreground">{section.count}</span>
              </li>
            ))}
          </ul>
        </nav>
        <div className="flex min-w-0 flex-col gap-8">
          {sections.map((section) => (
            <HeadedSection key={section.id} id={section.id} title={section.title}>
              {section.content}
            </HeadedSection>
          ))}
        </div>
      </div>
    </CatalogLinksContext>
  );
}

/** The sections in the order of the catalog; the entries of each keep the order of the manifest, by name. */
function buildSections(manifest: Manifest): CatalogSection[] {
  const dependencyTargets: ArgumentTargets = new Map(
    manifest.dependencies.map((dependency) => [dependency.name, "dependency"]),
  );
  const guardTargets: ArgumentTargets = new Map([
    ...manifest.guards.map((guard) => [guard.name, "guard"] as const),
    ...manifest.inputs.map((input) => [input.name, "input"] as const),
  ]);
  const services = manifest.dependencies.filter((dependency) => dependency.lifetime === "service");
  const dependencies = manifest.dependencies.filter((dependency) => dependency.lifetime !== "service");
  return [
    pagedSection(
      "Commands",
      "command",
      manifest.commands.map((command) => ({ ...command, note: command.kind === "staged" ? "staged" : null })),
    ),
    pagedSection("Queries", "query", manifest.queries),
    pagedSection("Events", "event", manifest.events),
    pagedSection(
      "Effects",
      "effect",
      manifest.effects.map((effect) => ({ ...effect, note: effect.category })),
    ),
    section("Guards", manifest.guards, (guard) => (
      <DeclarationEntry key={guard.name} kind="guard" name={guard.name} doc={guard.function.doc}>
        <Fact term="Type">
          <code className="font-mono">{guard.type}</code>
        </Fact>
        <FunctionFacts fn={guard.function} targets={guardTargets} />
      </DeclarationEntry>
    )),
    section("Inputs", manifest.inputs, (input) => (
      <DeclarationEntry key={input.name} kind="input" name={input.name} doc={input.doc}>
        <Fact term="Type">
          <code className="font-mono">{input.type}</code>
        </Fact>
      </DeclarationEntry>
    )),
    section("Message middlewares", manifest.message_middlewares, (middleware) => (
      <MiddlewareEntry key={middleware.name} kind="message-middleware" middleware={middleware} targets={guardTargets} />
    )),
    section("Effect middlewares", manifest.effect_middlewares, (middleware) => (
      <MiddlewareEntry key={middleware.name} kind="effect-middleware" middleware={middleware} targets={NO_TARGETS} />
    )),
    section("Services", services, (dependency) => (
      <DependencyEntry key={dependency.name} dependency={dependency} targets={dependencyTargets} />
    )),
    section("Dependencies", dependencies, (dependency) => (
      <DependencyEntry key={dependency.name} dependency={dependency} targets={dependencyTargets} />
    )),
  ];
}

function section<T>(title: string, items: readonly T[], renderItem: (item: T) => ReactNode): CatalogSection {
  return {
    id: sectionId(title),
    title,
    count: items.length,
    content: <div className="flex flex-col gap-1">{items.map(renderItem)}</div>,
  };
}

function pagedSection(title: string, kind: PagedDeclaration, entries: readonly PagedEntry[]): CatalogSection {
  return {
    id: sectionId(title),
    title,
    count: entries.length,
    content: <PagedEntryList kind={kind} entries={entries} />,
  };
}

/** The title in kebab case: `#message-middlewares`. */
function sectionId(title: string): string {
  return title.toLowerCase().replaceAll(" ", "-");
}

function MiddlewareEntry({
  kind,
  middleware,
  targets,
}: {
  kind: EntryKind;
  middleware: Middleware;
  targets: ArgumentTargets;
}) {
  return (
    <DeclarationEntry kind={kind} name={middleware.name} doc={middleware.function.doc}>
      <FunctionFacts fn={middleware.function} targets={targets} />
    </DeclarationEntry>
  );
}

/**
 * A service and any other dependency share the anchor kind, so a link from an argument does not depend on lifetime.
 * A dependency without a factory is built into fidem.
 */
function DependencyEntry({ dependency, targets }: { dependency: Dependency; targets: ArgumentTargets }) {
  return (
    <DeclarationEntry
      kind="dependency"
      name={dependency.name}
      doc={dependency.factory?.doc ?? null}
      note={
        <>
          <Badge variant="outline">{dependency.lifetime}</Badge>
          {dependency.factory === null && <Badge variant="secondary">built-in</Badge>}
        </>
      }
    >
      <Fact term="Type">
        <code className="font-mono">{dependency.type}</code>
      </Fact>
      <Fact term="Lifetime">{dependency.lifetime}</Fact>
      {dependency.factory !== null && <FunctionFacts fn={dependency.factory} targets={targets} />}
    </DeclarationEntry>
  );
}
