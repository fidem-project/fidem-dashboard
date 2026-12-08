import { Fact } from "@/components/fact";
import { CatalogEntryLink } from "@/entities/manifest/components/catalog-link";
import type { EntryKind } from "@/entities/manifest/utils/anchor";
import type { ArgumentTargets } from "@/entities/manifest/utils/argument-targets";
import type { Function as ManifestFunction } from "@/protocol.gen";

/** The function that implements a declaration and what its parameters get, each linked to its entry of the catalog. */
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
  return kind === undefined ? <code className="font-mono">{name}</code> : <CatalogEntryLink kind={kind} name={name} />;
}
