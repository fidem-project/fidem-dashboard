import type { PagedDeclaration } from "@/config/paths";
import { CatalogLink } from "@/entities/manifest/components/catalog-link";

/** The address names a declaration the shown manifest lacks: a wrong link, or another manifest picked. */
export function MissingDeclaration({ kind, name }: { kind: PagedDeclaration; name: string }) {
  return (
    <p>
      The manifest has no {kind} <code className="font-mono">{name}</code>. <CatalogLink>Open the catalog</CatalogLink>
    </p>
  );
}
