import type { ReactNode } from "react";
import { useParams } from "react-router";

import { LocalExecutionGraph } from "@/app/routes/lazy-graphs";
import { useRoleOutlet } from "@/app/routes/role-outlet";
import { GraphSuspense } from "@/components/graph/graph-suspense";
import { HeadedSection } from "@/components/headed-section";
import type { PagedDeclaration } from "@/config/paths";
import { findByName } from "@/entities/manifest/utils/find-by-name";
import { CommandPage, QueryPage } from "@/features/declaration/components/command-page";
import { EffectPage } from "@/features/declaration/components/effect-page";
import { EventPage } from "@/features/declaration/components/event-page";
import { MissingDeclaration } from "@/features/declaration/components/missing-declaration";
import type { Manifest } from "@/protocol.gen";

/** The page of the command, the query, the event or the effect the address names, in the shown manifest. */
export function DeclarationRoute({ kind }: { kind: PagedDeclaration }) {
  const { manifest } = useRoleOutlet();
  const name = useDeclarationName();
  return declarationPage(manifest, kind, name) ?? <MissingDeclaration kind={kind} name={name} />;
}

/** The page of the declaration, `undefined` when the manifest has none with the name. */
function declarationPage(manifest: Manifest, kind: PagedDeclaration, name: string): ReactNode {
  switch (kind) {
    case "command": {
      const command = findByName(manifest.commands, name);
      return (
        command && (
          <CommandPage command={command} manifest={manifest}>
            <ExecutionGraphSection kind={kind} name={name} />
          </CommandPage>
        )
      );
    }
    case "query": {
      const query = findByName(manifest.queries, name);
      return query && <QueryPage query={query} manifest={manifest} />;
    }
    case "event": {
      const event = findByName(manifest.events, name);
      return (
        event && (
          <EventPage event={event} manifest={manifest}>
            <ExecutionGraphSection kind={kind} name={name} />
          </EventPage>
        )
      );
    }
    case "effect": {
      const effect = findByName(manifest.effects, name);
      return effect && <EffectPage effect={effect} manifest={manifest} />;
    }
  }
}

/** The part of the execution graph the command or the event takes part in: the pages leave the graph to the screen. */
function ExecutionGraphSection({ kind, name }: { kind: "command" | "event"; name: string }) {
  const { manifest } = useRoleOutlet();
  return (
    <HeadedSection title="Execution graph">
      <GraphSuspense>
        <LocalExecutionGraph manifest={manifest} kind={kind} name={name} />
      </GraphSuspense>
    </HeadedSection>
  );
}

/** The route of a declaration has the name in its path. */
function useDeclarationName(): string {
  const { name } = useParams();
  if (name === undefined) {
    throw new Error("DeclarationRoute must be rendered by the route of a declaration");
  }
  return name;
}
