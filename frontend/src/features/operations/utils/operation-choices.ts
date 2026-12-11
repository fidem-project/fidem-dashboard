import { handlerLabel } from "@/entities/manifest/utils/handler-label";
import type { OperationKind } from "@/entities/manifest/utils/operation-kind";
import type { Manifest, OperationSummary } from "@/protocol.gen";

/** The names of the operations of one kind the filter offers. */
export interface OperationChoices {
  readonly kind: OperationKind;
  readonly names: readonly string[];
}

const KINDS = ["command_handler", "query_handler", "event_handler"] as const satisfies readonly OperationKind[];

/** Every operation the manifest declares, in its order: the rare ones too, which the list may not have now. */
export function manifestChoices(manifest: Manifest): readonly OperationChoices[] {
  return groupedChoices({
    command_handler: manifest.commands.map(({ name }) => name),
    query_handler: manifest.queries.map(({ name }) => name),
    event_handler: manifest.events.flatMap((event) => event.handlers.map(({ name }) => handlerLabel(event.name, name))),
  });
}

/** The operations of the list by name, while the manifest is unknown. */
export function listChoices(operations: readonly OperationSummary[]): readonly OperationChoices[] {
  const namesOf = (kind: OperationKind) =>
    [...new Set(operations.filter((operation) => operation.kind === kind).map(({ name }) => name))].toSorted();
  return groupedChoices({
    command_handler: namesOf("command_handler"),
    query_handler: namesOf("query_handler"),
    event_handler: namesOf("event_handler"),
  });
}

/**
 * The kinds that have names, in the order of `KINDS`. The filter goes by the name alone, so a name repeated in a later
 * kind is left out of it.
 */
function groupedChoices(names: Record<OperationKind, readonly string[]>): readonly OperationChoices[] {
  const offered = new Set<string>();
  const choices: OperationChoices[] = [];
  for (const kind of KINDS) {
    const kindNames = names[kind].filter((name) => !offered.has(name));
    for (const name of kindNames) {
      offered.add(name);
    }
    if (kindNames.length > 0) {
      choices.push({ kind, names: kindNames });
    }
  }
  return choices;
}
