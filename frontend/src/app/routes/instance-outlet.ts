import { useOutletContext } from "react-router";

/** What the layout of an instance gives to its tabs once the first snapshot of the registry has come. */
export interface InstanceLayoutContext {
  readonly instanceId: string;
  /** Whether the role of the address runs the instance in the last snapshot. */
  readonly isConnected: boolean;
  /** The manifest the instance runs or ran last, `null` while it has never been known. */
  readonly hash: string | null;
}

export function useInstanceLayout(): InstanceLayoutContext {
  return useOutletContext<InstanceLayoutContext>();
}
