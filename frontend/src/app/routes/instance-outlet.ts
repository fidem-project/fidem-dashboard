import { useOutletContext } from "react-router";

import type { RoleRef } from "@/config/paths";
import type { Instance } from "@/protocol.gen";

/** What the route of an instance gives to the layout of its tabs and to the pages of its operations. */
export interface InstanceRouteContext {
  readonly roleRef: RoleRef;
  readonly instanceId: string;
  /**
   * The instance in the role of the address in the last snapshot of the registry: `null` while the role does not run
   * it, `undefined` before the first snapshot.
   */
  readonly instance: Instance | null | undefined;
  /** The manifest the instance runs or ran last, `null` while it has never been known. */
  readonly hash: string | null;
}

/** What the layout of the tabs of an instance gives to its tabs once the first snapshot of the registry has come. */
export interface InstanceLayoutContext {
  readonly instanceId: string;
  /** Whether the role of the address runs the instance in the last snapshot. */
  readonly isConnected: boolean;
  /** The manifest the instance runs or ran last, `null` while it has never been known. */
  readonly hash: string | null;
}

export function useInstanceRoute(): InstanceRouteContext {
  return useOutletContext<InstanceRouteContext>();
}

export function useInstanceLayout(): InstanceLayoutContext {
  return useOutletContext<InstanceLayoutContext>();
}
