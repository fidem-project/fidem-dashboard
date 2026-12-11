import { DeclarationLink } from "@/entities/manifest/components/declaration-link";
import type { OperationKind } from "@/entities/manifest/utils/operation-kind";
import { operationTarget } from "@/entities/manifest/utils/operation-target";
import type { Manifest } from "@/protocol.gen";

/**
 * The name of an operation, a link to its page once the manifest is known and declares it, otherwise plain text: the
 * page of a command or a query, the anchor of a handler of an event.
 */
export function OperationName({
  operation,
  manifest,
}: {
  operation: { readonly kind: OperationKind; readonly name: string };
  manifest: Manifest | null;
}) {
  const name = <code className="font-mono [overflow-wrap:anywhere]">{operation.name}</code>;
  const target = manifest === null ? undefined : operationTarget(manifest, operation);
  if (target === undefined) {
    return name;
  }
  return <DeclarationLink {...target}>{name}</DeclarationLink>;
}
