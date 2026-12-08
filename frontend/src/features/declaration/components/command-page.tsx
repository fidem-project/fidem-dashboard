import type { ReactNode } from "react";

import { Fact } from "@/components/fact";
import { HeadedSection } from "@/components/headed-section";
import { DeclarationPage, TypeFacts } from "@/features/declaration/components/declaration-page";
import { JsonSchema } from "@/features/declaration/components/json-schema";
import { MessageHandler } from "@/features/declaration/components/message-handler";
import type { Command, Manifest, Query } from "@/protocol.gen";

/** The sections from other features, such as the execution graph, come from the screen and follow the own ones. */
export function CommandPage({
  command,
  manifest,
  children,
}: {
  command: Command;
  manifest: Manifest;
  children: ReactNode;
}) {
  return (
    <DeclarationPage
      kind="command"
      name={command.name}
      doc={command.doc}
      facts={
        <>
          <TypeFacts type={command.type} version={command.version} />
          <Fact term="Execution">{command.kind}</Fact>
        </>
      }
    >
      <RequestSections request={command} manifest={manifest} />
      {children}
    </DeclarationPage>
  );
}

/** A query is a command without the mode of execution and without events. */
export function QueryPage({ query, manifest }: { query: Query; manifest: Manifest }) {
  return (
    <DeclarationPage
      kind="query"
      name={query.name}
      doc={query.doc}
      facts={<TypeFacts type={query.type} version={query.version} />}
    >
      <RequestSections request={query} manifest={manifest} />
    </DeclarationPage>
  );
}

/** The schemas of the message and the result of a command or a query, then its handler. */
function RequestSections({ request, manifest }: { request: Command | Query; manifest: Manifest }) {
  return (
    <>
      <HeadedSection title="Message">
        <JsonSchema schema={request.schema} error={request.schema_error} />
      </HeadedSection>
      <HeadedSection title="Result">
        <dl>
          <Fact term="Type">
            <code className="font-mono">{request.result}</code>
          </Fact>
        </dl>
        <JsonSchema schema={request.result_schema} error={request.result_schema_error} />
      </HeadedSection>
      <HeadedSection title="Handler">
        <MessageHandler handler={request} label={request.name} manifest={manifest} />
      </HeadedSection>
    </>
  );
}
