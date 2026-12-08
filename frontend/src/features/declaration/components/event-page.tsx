import type { ReactNode } from "react";

import { HeadedSection } from "@/components/headed-section";
import { Badge } from "@/components/ui/badge";
import { DeclarationLink } from "@/entities/manifest/components/declaration-link";
import { DeclarationPage, TypeFacts } from "@/features/declaration/components/declaration-page";
import { JsonSchema } from "@/features/declaration/components/json-schema";
import { MessageHandler } from "@/features/declaration/components/message-handler";
import { handlerAnchorId } from "@/entities/manifest/utils/anchor";
import { handlerLabel } from "@/entities/manifest/utils/handler-label";
import { findPublishers } from "@/features/declaration/utils/publishers";
import type { Event, EventHandler, Manifest } from "@/protocol.gen";

/** The sections from other features, such as the execution graph, come from the screen and follow the own ones. */
export function EventPage({ event, manifest, children }: { event: Event; manifest: Manifest; children: ReactNode }) {
  const publishers = findPublishers(manifest, event.name);
  return (
    <DeclarationPage
      kind="event"
      name={event.name}
      doc={event.doc}
      facts={<TypeFacts type={event.type} version={event.version} />}
    >
      <HeadedSection title="Message">
        <JsonSchema schema={event.schema} error={event.schema_error} />
      </HeadedSection>
      {publishers.length > 0 && (
        <HeadedSection title="Published by">
          <ul role="list">
            {publishers.map((publisher) => (
              <li key={publisher.label}>
                <DeclarationLink kind={publisher.kind} name={publisher.name} anchor={publisher.anchor}>
                  <code className="font-mono">{publisher.label}</code>
                </DeclarationLink>
              </li>
            ))}
          </ul>
        </HeadedSection>
      )}
      {event.handlers.length > 0 && (
        <HeadedSection title="Handlers">
          {event.handlers.map((handler) => (
            <HeadedSection
              key={handler.name}
              id={handlerAnchorId(handler.name)}
              title={<HandlerTitle handler={handler} />}
            >
              <MessageHandler handler={handler} label={handlerLabel(event.name, handler.name)} manifest={manifest} />
            </HeadedSection>
          ))}
        </HeadedSection>
      )}
      {children}
    </DeclarationPage>
  );
}

/** The space keeps the name and the mark apart in the accessible name, which the gap of the flexbox does not. */
function HandlerTitle({ handler }: { handler: EventHandler }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <code className="font-mono">{handler.name}</code>{" "}
      {handler.kind === "staged" && <Badge variant="secondary">staged</Badge>}
    </span>
  );
}
