import { Link } from "react-router";

import { instancePath, type RoleRef } from "@/config/paths";
import { formatInstanceCount } from "@/entities/registry/instance-count";
import { InstanceLoadSummary } from "@/features/applications/components/instance-load-summary";
import { formatAge } from "@/features/applications/utils/instance-age";
import type { Instance } from "@/protocol.gen";

/** A longer list is collapsed: a role may run dozens of instances. */
const MAX_EXPANDED = 5;

export function InstanceList({
  roleRef,
  instances,
  now,
}: {
  roleRef: RoleRef;
  instances: readonly Instance[];
  now: number;
}) {
  const list = (
    <ul role="list" className="flex flex-col gap-1">
      {instances.map((instance) => (
        <li key={instance.id} className="flex flex-wrap gap-x-3">
          <Link to={instancePath(roleRef, instance.id)} className="font-mono underline underline-offset-4">
            {instance.id}
          </Link>
          <InstanceAge connectedAt={instance.connected_at} now={now} />
          <InstanceLoadSummary instanceId={instance.id} />
        </li>
      ))}
    </ul>
  );
  if (instances.length <= MAX_EXPANDED) {
    return list;
  }
  return (
    <details>
      <summary className="text-muted-foreground cursor-pointer">Show {formatInstanceCount(instances.length)}</summary>
      {list}
    </details>
  );
}

/** `connectedAt` is ISO 8601 with the offset, so it is a valid `dateTime` as is. */
function InstanceAge({ connectedAt, now }: { connectedAt: string; now: number }) {
  const connectedAtMs = Date.parse(connectedAt);
  return (
    <time dateTime={connectedAt} title={new Date(connectedAtMs).toLocaleString()} className="text-muted-foreground">
      connected {formatAge(connectedAtMs, now)}
    </time>
  );
}
