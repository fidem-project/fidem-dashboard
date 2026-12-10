import { Fact } from "@/components/fact";
import { DeclarationLink } from "@/entities/manifest/components/declaration-link";
import { useManifestLinks } from "@/entities/manifest/hooks/manifest-links";
import { guardTargets } from "@/entities/manifest/utils/argument-targets";
import { FunctionDetails } from "@/features/declaration/components/function-details";
import { RunOrder } from "@/features/declaration/components/run-order";
import { messageRunOrder, type MessageHandlerFields } from "@/features/declaration/utils/run-order";
import type { Command, Manifest } from "@/protocol.gen";

/** The fields a command, a query and an event handler share; a query publishes nothing. */
type HandlerFields = MessageHandlerFields & Partial<Pick<Command, "events">>;

/** The handler of a message: its function, what its parameters get and the events it may publish, then what runs. */
export function MessageHandler({
  handler,
  label,
  manifest,
}: {
  handler: HandlerFields;
  /** The name of the handler: the message, or the event and the handler of an event. */
  label: string;
  manifest: Manifest;
}) {
  const links = useManifestLinks();
  const events = handler.events ?? [];
  return (
    <>
      <FunctionDetails fn={handler.handler} targets={guardTargets(manifest)}>
        {events.length > 0 && (
          <Fact term="Publishes">
            <ul role="list">
              {events.map((name) => (
                <li key={name}>
                  <DeclarationLink kind="event" name={name}>
                    <code className="font-mono">{name}</code>
                  </DeclarationLink>
                </li>
              ))}
            </ul>
          </Fact>
        )}
      </FunctionDetails>
      <RunOrder label={label} steps={messageRunOrder(handler, label, links)} />
    </>
  );
}
