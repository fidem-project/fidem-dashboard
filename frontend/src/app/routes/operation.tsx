import { useParams, useSearchParams } from "react-router";

import { type InstanceRouteContext, useInstanceRoute } from "@/app/routes/instance-outlet";
import { NotFound } from "@/app/routes/not-found";
import { CONNECTION_PARAM } from "@/config/paths";
import { useOperation } from "@/entities/operations/operations-context";
import { OperationView } from "@/features/operations/components/operation-view";

/** The numbers of operations: the agent counts them from 1. */
const OPERATION_ID = /^[1-9]\d*$/;

/**
 * The page of an operation of the instance. A number that is not one is not found without asking the server.
 *
 * The key starts each operation afresh: the collapsed steps belong to one operation.
 */
export function OperationRoute() {
  const route = useInstanceRoute();
  const { operation } = useParams();
  const [searchParams] = useSearchParams();
  const connectedAt = searchParams.get(CONNECTION_PARAM);
  if (operation === undefined || !OPERATION_ID.test(operation)) {
    return <NotFound />;
  }
  const id = Number(operation);
  return <OperationPage key={JSON.stringify([id, connectedAt])} route={route} id={id} connectedAt={connectedAt} />;
}

function OperationPage({
  route,
  id,
  connectedAt,
}: {
  route: InstanceRouteContext;
  id: number;
  connectedAt: string | null;
}) {
  const watched = useOperation(route.instanceId, connectedAt, id);
  return (
    <OperationView
      roleRef={route.roleRef}
      instanceId={route.instanceId}
      instance={route.instance}
      hash={route.hash}
      id={id}
      connectedAt={connectedAt}
      watched={watched}
    />
  );
}
