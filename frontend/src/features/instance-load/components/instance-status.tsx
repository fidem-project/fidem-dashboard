import { StatusMessage, StatusRegion } from "@/components/status-message";

/** Tells that the instance is gone from the registry, or that it sends no metrics. */
export function InstanceStatus({ isConnected, reportsNoLoad }: { isConnected: boolean; reportsNoLoad: boolean }) {
  return (
    <StatusRegion>
      {!isConnected && <StatusMessage>This instance is not connected.</StatusMessage>}
      {isConnected && reportsNoLoad && <StatusMessage>The instance reports no load.</StatusMessage>}
    </StatusRegion>
  );
}
