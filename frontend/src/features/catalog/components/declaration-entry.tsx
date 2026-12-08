import type { ReactNode } from "react";

import { AnchorLink } from "@/features/catalog/components/anchor-link";
import { anchorId, type EntryKind } from "@/features/catalog/utils/anchor";
import { docSummary } from "@/features/catalog/utils/doc-summary";
import type { Function as ManifestFunction } from "@/protocol.gen";

/**
 * A guard, an input, a middleware or a dependency: it has no page of its own, so it opens in place. A link to its
 * anchor opens it too.
 */
export function DeclarationEntry({
  kind,
  name,
  doc,
  note,
  children,
}: {
  kind: EntryKind;
  name: string;
  doc: string | null;
  note?: ReactNode;
  children: ReactNode;
}) {
  const summary = docSummary(doc);
  return (
    <details id={anchorId(kind, name)}>
      <summary className="cursor-pointer">
        <span className="inline-flex flex-wrap items-center gap-2">
          <code className="font-mono font-medium">{name}</code>
          {note}
          {summary !== null && <span className="text-muted-foreground">{summary}</span>}
        </span>
      </summary>
      <div className="mt-2 mb-4 flex flex-col gap-3 border-l pl-4">
        <dl className="flex flex-col gap-1">{children}</dl>
        {doc !== null && <pre className="bg-muted overflow-x-auto rounded-md p-3 text-sm">{doc}</pre>}
      </div>
    </details>
  );
}

/** One term of an entry, inside `DeclarationEntry`. */
export function Fact({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap gap-x-3">
      <dt className="text-muted-foreground">{term}</dt>
      <dd className="min-w-0 [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

/**
 * What the arguments of a function bind to by name: dependencies for a factory or an effect handler; guards and inputs
 * for a guard or a message middleware. A name without an entry, as the builtin `message`, is not linked.
 */
export type ArgumentTargets = ReadonlyMap<string, EntryKind>;

/** The function that implements the entry and what its parameters get, each linked to its entry. */
export function FunctionFacts({ fn, targets }: { fn: ManifestFunction; targets: ArgumentTargets }) {
  return (
    <>
      <Fact term="Function">
        <code className="font-mono">{fn.path}</code>
      </Fact>
      {fn.arguments.length > 0 && (
        <Fact term="Arguments">
          <ul role="list">
            {fn.arguments.map((argument) => (
              <li key={argument.parameter}>
                <code className="font-mono">{argument.parameter}</code> →{" "}
                <ArgumentTarget name={argument.dependency} kind={targets.get(argument.dependency)} />
              </li>
            ))}
          </ul>
        </Fact>
      )}
    </>
  );
}

function ArgumentTarget({ name, kind }: { name: string; kind: EntryKind | undefined }) {
  const code = <code className="font-mono">{name}</code>;
  return kind === undefined ? code : <AnchorLink id={anchorId(kind, name)}>{code}</AnchorLink>;
}
