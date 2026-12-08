import type { ReactNode } from "react";

import { Fact } from "@/components/fact";
import { HeadedSection } from "@/components/headed-section";
import { Preformatted } from "@/components/preformatted";
import type { PagedDeclaration } from "@/config/paths";

const KIND_TITLES = {
  command: "Command",
  query: "Query",
  event: "Event",
  effect: "Effect",
} as const satisfies Record<PagedDeclaration, string>;

/** The page of a declaration under the heading of the role: its kind and name, its docstring and its facts. */
export function DeclarationPage({
  kind,
  name,
  doc,
  facts,
  children,
}: {
  kind: PagedDeclaration;
  name: string;
  doc: string | null;
  facts: ReactNode;
  children: ReactNode;
}) {
  return (
    <HeadedSection
      title={
        <>
          <span className="text-muted-foreground font-normal">{KIND_TITLES[kind]}</span>{" "}
          <code className="font-mono">{name}</code>
        </>
      }
    >
      {doc !== null && <Preformatted>{doc}</Preformatted>}
      <dl className="flex flex-col gap-1">{facts}</dl>
      {children}
    </HeadedSection>
  );
}

/** The type and the version of a message or an effect. */
export function TypeFacts({ type, version }: { type: string; version: number }) {
  return (
    <>
      <Fact term="Type">
        <code className="font-mono">{type}</code>
      </Fact>
      <Fact term="Version">{version}</Fact>
    </>
  );
}
