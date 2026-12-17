import type { ReactNode } from "react";
import { useParams } from "react-router";

import { useRoleOutlet } from "@/app/routes/role-outlet";
import { HeadedSection } from "@/components/headed-section";
import type { PagedDeclaration } from "@/config/paths";
import { findByName } from "@/entities/manifest/utils/find-by-name";
import { CommandPage, QueryPage } from "@/features/declaration/components/command-page";
import { EffectPage } from "@/features/declaration/components/effect-page";
import { EventPage } from "@/features/declaration/components/event-page";
import { MissingDeclaration } from "@/features/declaration/components/missing-declaration";
import { ExecuteSection } from "@/features/execution/components/execute-section";
import type { ExecutableKind } from "@/features/execution/utils/executable-kind";
import { LocalExecutionGraph } from "@/features/execution-graph/components/local-execution-graph";
import type { Command, Manifest, Query } from "@/protocol.gen";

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
          <CommandPage
            command={command}
            manifest={manifest}
            execution={<RequestExecution kind={kind} request={command} />}
          >
            <ExecutionGraphSection kind={kind} name={name} />
          </CommandPage>
        )
      );
    }
    case "query": {
      const query = findByName(manifest.queries, name);
      return (
        query && (
          <QueryPage query={query} manifest={manifest} execution={<RequestExecution kind={kind} request={query} />} />
        )
      );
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

/** The execution of the command or the query on the instances of the role. */
function RequestExecution({ kind, request }: { kind: ExecutableKind; request: Command | Query }) {
  const { manifest, hash } = useRoleOutlet();
  return <ExecuteSection kind={kind} request={request} manifest={manifest} hash={hash} />;
}

/** The part of the execution graph the command or the event takes part in: the pages leave the graph to the screen. */
function ExecutionGraphSection({ kind, name }: { kind: "command" | "event"; name: string }) {
  const { manifest } = useRoleOutlet();
  return (
    <HeadedSection title="Execution graph">
      <LocalExecutionGraph manifest={manifest} kind={kind} name={name} />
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
