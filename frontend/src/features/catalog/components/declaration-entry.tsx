import type { ReactNode } from "react";

import { Preformatted } from "@/components/preformatted";
import { anchorId, type EntryKind } from "@/entities/manifest/utils/anchor";
import { docSummary } from "@/entities/manifest/utils/doc-summary";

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
        {doc !== null && <Preformatted>{doc}</Preformatted>}
      </div>
    </details>
  );
}
