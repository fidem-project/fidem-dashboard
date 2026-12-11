import { StatusMessage, StatusRegion } from "@/components/status-message";

/** Tells that the instance is gone from the registry: the tabs keep what it sent. */
export function InstanceStatus({ isConnected }: { isConnected: boolean }) {
  return <StatusRegion>{!isConnected && <StatusMessage>This instance is not connected.</StatusMessage>}</StatusRegion>;
}
