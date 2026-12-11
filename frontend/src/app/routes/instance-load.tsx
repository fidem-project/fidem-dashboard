import { useInstanceLayout } from "@/app/routes/instance-outlet";
import { AwaitedDataStatus } from "@/components/awaited-data-status";
import { instanceLoad } from "@/entities/metrics/instance-load";
import { useInstanceMetrics } from "@/entities/metrics/metrics-context";
import { LoadView } from "@/features/load/components/load-view";

/** The tab Load of an instance: its load over the last seconds and over the history. */
export function InstanceLoadRoute() {
  const { instanceId, isConnected, hash } = useInstanceLayout();
  const { series, history } = useInstanceMetrics(instanceId, { window: true });
  const load = instanceLoad(series);
  return (
    <>
      <AwaitedDataStatus
        isAwaited={isConnected && load === null}
        waiting="Waiting for the load…"
        silence="The instance reports no load."
      />
      <LoadView load={load} history={history} hash={hash} />
    </>
  );
}
