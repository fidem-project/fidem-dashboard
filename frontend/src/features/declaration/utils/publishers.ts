import type { PagedDeclaration } from "@/config/paths";
import { handlerAnchorId } from "@/entities/manifest/utils/anchor";
import { handlerLabel } from "@/entities/manifest/utils/handler-label";
import type { Manifest } from "@/protocol.gen";

/** A command or an event handler that may publish an event, as a link: a handler leads to its place on its event. */
export interface Publisher {
  /** A handler is named after its event, as the operations of the engine are: `transfer_made.record_activity`. */
  readonly label: string;
  readonly kind: PagedDeclaration;
  readonly name: string;
  readonly anchor?: string;
}

/**
 * The commands, then the event handlers, that list the event among the ones they publish. The manifest already lists
 * the declared subclasses of a declared base, so the names match as they are.
 */
export function findPublishers(manifest: Manifest, eventName: string): Publisher[] {
  const commands = manifest.commands
    .filter((command) => command.events.includes(eventName))
    .map((command): Publisher => ({ label: command.name, kind: "command", name: command.name }));
  const handlers = manifest.events.flatMap((event) =>
    event.handlers
      .filter((handler) => handler.events.includes(eventName))
      .map((handler): Publisher => ({
        label: handlerLabel(event.name, handler.name),
        kind: "event",
        name: event.name,
        anchor: handlerAnchorId(handler.name),
      })),
  );
  return [...commands, ...handlers];
}
