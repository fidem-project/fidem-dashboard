import { Link } from "react-router";

import { Badge } from "@/components/ui/badge";
import { declarationPath, type PagedDeclaration } from "@/config/paths";
import { useCatalogLinks } from "@/features/catalog/hooks/catalog-links";
import { anchorId } from "@/features/catalog/utils/anchor";
import { docSummary } from "@/features/catalog/utils/doc-summary";

export interface PagedEntry {
  readonly name: string;
  readonly doc: string | null;
  /** A short trait next to the name: the staged mode of a command, the category of an effect. */
  readonly note?: string | null;
}

/** Commands, queries, events or effects: each links to its own page, which keeps the manifest of the catalog. */
export function PagedEntryList({ kind, entries }: { kind: PagedDeclaration; entries: readonly PagedEntry[] }) {
  const { role, search } = useCatalogLinks();
  return (
    <ul role="list" className="flex flex-col gap-2">
      {entries.map((entry) => {
        const summary = docSummary(entry.doc);
        return (
          <li key={entry.name} id={anchorId(kind, entry.name)} className="flex flex-col">
            <span className="flex flex-wrap items-center gap-2">
              <Link
                to={{ pathname: declarationPath(role, kind, entry.name), search }}
                className="font-mono font-medium underline underline-offset-4"
              >
                {entry.name}
              </Link>
              {entry.note != null && <Badge variant="secondary">{entry.note}</Badge>}
            </span>
            {summary !== null && <span className="text-muted-foreground">{summary}</span>}
          </li>
        );
      })}
    </ul>
  );
}
