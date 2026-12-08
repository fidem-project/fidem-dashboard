import { useOutletContext } from "react-router";

import type { RoleRef } from "@/config/paths";
import type { Manifest } from "@/protocol.gen";

/** What the role layout gives to the pages of the role: they render only once the manifest is loaded. */
export interface RoleOutletContext {
  readonly roleRef: RoleRef;
  readonly manifest: Manifest;
}

export function useRoleOutlet(): RoleOutletContext {
  return useOutletContext<RoleOutletContext>();
}
