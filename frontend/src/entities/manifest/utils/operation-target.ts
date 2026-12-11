import type { PagedDeclaration } from "@/config/paths";
import { handlerAnchorId } from "@/entities/manifest/utils/anchor";
import { findByName } from "@/entities/manifest/utils/find-by-name";
import { handlerLabel } from "@/entities/manifest/utils/handler-label";
import type { Manifest, OperationMetrics } from "@/protocol.gen";

/** A page of a command, a query, an event or an effect, and a place on it, such as a handler of an event. */
export interface DeclarationTarget {
  readonly kind: PagedDeclaration;
  readonly name: string;
  readonly anchor?: string;
}

/**
 * The page of the operation in the manifest, `undefined` when the manifest does not declare it.
 *
 * The handler of an event is found by its label, `event.handler`, among the handlers of the manifest: either name may
 * have a dot, so the label cannot be split.
 */
export function operationTarget(
  manifest: Manifest,
  { kind, name }: Pick<OperationMetrics, "kind" | "name">,
): DeclarationTarget | undefined {
  switch (kind) {
    case "command_handler":
      return findByName(manifest.commands, name) === undefined ? undefined : { kind: "command", name };
    case "query_handler":
      return findByName(manifest.queries, name) === undefined ? undefined : { kind: "query", name };
    case "event_handler":
      return eventHandlerTarget(manifest, name);
  }
}

function eventHandlerTarget(manifest: Manifest, label: string): DeclarationTarget | undefined {
  for (const event of manifest.events) {
    const handler = event.handlers.find((candidate) => handlerLabel(event.name, candidate.name) === label);
    if (handler !== undefined) {
      return { kind: "event", name: event.name, anchor: handlerAnchorId(handler.name) };
    }
  }
  return undefined;
}
