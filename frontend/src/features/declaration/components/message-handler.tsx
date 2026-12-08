import { CatalogEntryLink } from "@/entities/manifest/components/catalog-link";
import { DeclarationLink } from "@/entities/manifest/components/declaration-link";
import { guardTargets } from "@/entities/manifest/utils/argument-targets";
import { findByName } from "@/entities/manifest/utils/find-by-name";
import {
  FunctionDetails,
  LinkedEntriesFact,
  MiddlewaresFact,
  type LinkedEntry,
} from "@/features/declaration/components/function-details";
import type { Command, Manifest, Query } from "@/protocol.gen";

/** The fields a command, a query and an event handler share; a query publishes nothing. */
type HandlerFields = Pick<Query, "handler" | "middlewares" | "guards" | "inputs"> & Partial<Pick<Command, "events">>;

/**
 * The handler of a message: its function, what its parameters get, the middlewares and guards that run, the inputs the
 * guards need and the events it may publish.
 */
export function MessageHandler({ handler, manifest }: { handler: HandlerFields; manifest: Manifest }) {
  const guards = handler.guards.map((name) => typedEntry("guard", name, findByName(manifest.guards, name)?.type));
  const inputs = handler.inputs.map((name) => typedEntry("input", name, findByName(manifest.inputs, name)?.type));
  const events = (handler.events ?? []).map((name) => ({
    name,
    link: (
      <DeclarationLink kind="event" name={name}>
        <code className="font-mono">{name}</code>
      </DeclarationLink>
    ),
  }));
  return (
    <FunctionDetails fn={handler.handler} targets={guardTargets(manifest)}>
      <MiddlewaresFact kind="message-middleware" names={handler.middlewares} manifest={manifest} />
      <LinkedEntriesFact term="Guards" entries={guards} ordered />
      <LinkedEntriesFact term="Inputs" entries={inputs} />
      <LinkedEntriesFact term="Publishes" entries={events} />
    </FunctionDetails>
  );
}

/** A guard or an input with the type of its value. */
function typedEntry(kind: "guard" | "input", name: string, type: string | undefined): LinkedEntry {
  return {
    name,
    link: <CatalogEntryLink kind={kind} name={name} />,
    detail: type === undefined ? null : <code className="font-mono">{type}</code>,
  };
}
