import type { ReactNode } from "react";

import { Fact } from "@/components/fact";
import { Preformatted } from "@/components/preformatted";
import { CatalogEntryLink } from "@/entities/manifest/components/catalog-link";
import { FunctionFacts } from "@/entities/manifest/components/function-facts";
import type { ArgumentTargets } from "@/entities/manifest/utils/argument-targets";
import { docSummary } from "@/entities/manifest/utils/doc-summary";
import { findByName } from "@/entities/manifest/utils/find-by-name";
import type { Function as ManifestFunction, Manifest } from "@/protocol.gen";

/** The function of a handler with its facts, then its docstring. */
export function FunctionDetails({
  fn,
  targets,
  children,
}: {
  fn: ManifestFunction;
  targets: ArgumentTargets;
  /** The facts after the function and its arguments. */
  children: ReactNode;
}) {
  return (
    <>
      <dl className="flex flex-col gap-1">
        <FunctionFacts fn={fn} targets={targets} />
        {children}
      </dl>
      {fn.doc !== null && <Preformatted>{fn.doc}</Preformatted>}
    </>
  );
}

/** The middlewares that run, from the outer one, each with the summary of its docstring; nothing without any. */
export function MiddlewaresFact({
  kind,
  names,
  manifest,
}: {
  kind: "message-middleware" | "effect-middleware";
  names: readonly string[];
  manifest: Manifest;
}) {
  const declared = kind === "message-middleware" ? manifest.message_middlewares : manifest.effect_middlewares;
  const entries = names.map((name) => ({
    name,
    link: <CatalogEntryLink kind={kind} name={name} />,
    detail: docSummary(findByName(declared, name)?.function.doc ?? null),
  }));
  return <LinkedEntriesFact term="Middlewares" entries={entries} ordered />;
}

export interface LinkedEntry {
  readonly name: string;
  readonly link: ReactNode;
  /** A short trait after the link, such as a type. */
  readonly detail?: ReactNode;
}

/** Named entries in a fact, each a link with its trait after it; nothing without any. */
export function LinkedEntriesFact({
  term,
  entries,
  ordered = false,
}: {
  term: string;
  entries: readonly LinkedEntry[];
  /** Whether the order means the order of running. */
  ordered?: boolean;
}) {
  if (entries.length === 0) {
    return null;
  }
  const List = ordered ? "ol" : "ul";
  return (
    <Fact term={term}>
      <List role="list">
        {entries.map((entry) => (
          <li key={entry.name}>
            {entry.link}
            {entry.detail != null && <span className="text-muted-foreground"> {entry.detail}</span>}
          </li>
        ))}
      </List>
    </Fact>
  );
}
