import { useInstanceLayout } from "@/app/routes/instance-outlet";
import { AwaitedDataStatus } from "@/components/awaited-data-status";
import { useInstanceOperations } from "@/entities/operations/operations-context";
import { OperationsView } from "@/features/operations/components/operations-view";

/**
 * The tab Operations of an instance: the operations it runs and the last ones it finished. The list of an instance that
 * is gone stays, as the server keeps it.
 */
export function InstanceOperationsRoute() {
  const { instanceId, isConnected, hash } = useInstanceLayout();
  const list = useInstanceOperations(instanceId);
  return (
    <>
      <AwaitedDataStatus
        isAwaited={isConnected && list === null}
        waiting="Waiting for operations…"
        silence="The instance reports no operations."
      />
      {list !== null && <OperationsView instanceId={instanceId} list={list} hash={hash} isConnected={isConnected} />}
    </>
  );
}
