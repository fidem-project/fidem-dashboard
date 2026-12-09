import { cn } from "cn";
import type { ReactNode } from "react";

import { DeclarationLink } from "@/entities/manifest/components/declaration-link";
import { formatCount, formatPercentile, formatRate } from "@/entities/metrics/format-load";
import type { OperationLoad } from "@/entities/metrics/instance-load";
import { operationKey } from "@/entities/metrics/metrics-series";
import { operationTarget } from "@/features/instance-load/utils/operation-target";
import type { Manifest } from "@/protocol.gen";

const KIND_LABELS = {
  command_handler: "command",
  query_handler: "query",
  event_handler: "event handler",
} as const satisfies Record<OperationLoad["kind"], string>;

/**
 * The load of each operation, in the given order. A name leads to its page once the manifest is known and declares it,
 * otherwise it is plain text.
 */
export function OperationTable({
  operations,
  manifest,
}: {
  operations: readonly OperationLoad[];
  manifest: Manifest | null;
}) {
  if (operations.length === 0) {
    return <p className="text-muted-foreground">No operation has started yet.</p>;
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        {/* The heading of the section shows the period, the caption only names the table. */}
        <caption className="sr-only">Operations</caption>
        <thead className="text-muted-foreground">
          <tr className="border-b">
            <HeaderCell>Operation</HeaderCell>
            <HeaderCell>Kind</HeaderCell>
            <HeaderCell isNumeric>Operations/s</HeaderCell>
            <HeaderCell isNumeric>Errors/s</HeaderCell>
            <HeaderCell isNumeric>In flight</HeaderCell>
            <HeaderCell isNumeric>p50</HeaderCell>
            <HeaderCell isNumeric>p95</HeaderCell>
          </tr>
        </thead>
        <tbody>
          {operations.map((operation) => (
            <tr key={operationKey(operation)} className="border-b last:border-b-0">
              <th scope="row" className="py-2 pe-4 text-start font-normal">
                <OperationName operation={operation} manifest={manifest} />
              </th>
              <td className="text-muted-foreground py-2 pe-4">{KIND_LABELS[operation.kind]}</td>
              <NumberCell>{formatRate(operation.operationsPerSecond)}</NumberCell>
              <NumberCell>{formatRate(operation.errorsPerSecond)}</NumberCell>
              <NumberCell>{formatCount(operation.inFlight)}</NumberCell>
              <NumberCell>{formatPercentile(operation.p50)}</NumberCell>
              <NumberCell>{formatPercentile(operation.p95)}</NumberCell>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function OperationName({ operation, manifest }: { operation: OperationLoad; manifest: Manifest | null }) {
  const name = <code className="font-mono [overflow-wrap:anywhere]">{operation.name}</code>;
  const target = manifest === null ? undefined : operationTarget(manifest, operation);
  if (target === undefined) {
    return name;
  }
  return <DeclarationLink {...target}>{name}</DeclarationLink>;
}

function HeaderCell({ isNumeric = false, children }: { isNumeric?: boolean; children: ReactNode }) {
  return (
    <th scope="col" className={cn("py-2 font-medium", isNumeric ? "ps-4 text-end" : "pe-4 text-start")}>
      {children}
    </th>
  );
}

function NumberCell({ children }: { children: ReactNode }) {
  return <td className="py-2 ps-4 text-end whitespace-nowrap tabular-nums">{children}</td>;
}
