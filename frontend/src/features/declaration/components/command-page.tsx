import type { ReactNode } from "react";

import { Fact } from "@/components/fact";
import { HeadedSection } from "@/components/headed-section";
import { DeclarationPage, TypeFacts } from "@/features/declaration/components/declaration-page";
import { JsonSchema } from "@/features/declaration/components/json-schema";
import { MessageHandler } from "@/features/declaration/components/message-handler";
import type { Command, Manifest, Query } from "@/protocol.gen";

/** The sections from other features come from the screen: the execution before the handler, the rest at the end. */
export function CommandPage({
  command,
  manifest,
  execution,
  children,
}: {
  command: Command;
  manifest: Manifest;
  execution: ReactNode;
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
      <RequestSections request={command} manifest={manifest} execution={execution} />
      {children}
    </DeclarationPage>
  );
}

/** A query is a command without the mode of execution and without events. */
export function QueryPage({ query, manifest, execution }: { query: Query; manifest: Manifest; execution: ReactNode }) {
  return (
    <DeclarationPage
      kind="query"
      name={query.name}
      doc={query.doc}
      facts={<TypeFacts type={query.type} version={query.version} />}
    >
      <RequestSections request={query} manifest={manifest} execution={execution} />
    </DeclarationPage>
  );
}

/** The schemas of the message and the result of a command or a query, then its execution and its handler. */
function RequestSections({
  request,
  manifest,
  execution,
}: {
  request: Command | Query;
  manifest: Manifest;
  execution: ReactNode;
}) {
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
      {execution}
      <HeadedSection title="Handler">
        <MessageHandler handler={request} label={request.name} manifest={manifest} />
      </HeadedSection>
    </>
  );
}
