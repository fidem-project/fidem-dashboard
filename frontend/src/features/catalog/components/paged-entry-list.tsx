import { Badge } from "@/components/ui/badge";
import type { PagedDeclaration } from "@/config/paths";
import { DeclarationLink } from "@/entities/manifest/components/declaration-link";
import { anchorId } from "@/entities/manifest/utils/anchor";
import { docSummary } from "@/entities/manifest/utils/doc-summary";

export interface PagedEntry {
  readonly name: string;
  readonly doc: string | null;
  /** A short trait next to the name: the staged mode of a command, the category of an effect. */
  readonly note?: string | null;
}

/** Commands, queries, events or effects: each links to its own page, which keeps the manifest of the catalog. */
export function PagedEntryList({ kind, entries }: { kind: PagedDeclaration; entries: readonly PagedEntry[] }) {
  return (
    <ul role="list" className="flex flex-col gap-2">
      {entries.map((entry) => {
        const summary = docSummary(entry.doc);
        return (
          <li key={entry.name} id={anchorId(kind, entry.name)} className="flex flex-col">
            <span className="flex flex-wrap items-center gap-2">
              <DeclarationLink kind={kind} name={entry.name}>
                <code className="font-mono font-medium">{entry.name}</code>
              </DeclarationLink>
              {entry.note != null && <Badge variant="secondary">{entry.note}</Badge>}
            </span>
            {summary !== null && <span className="text-muted-foreground">{summary}</span>}
          </li>
        );
      })}
    </ul>
  );
}
