import { useOutletContext } from "react-router";

import type { Manifest } from "@/protocol.gen";

/** What the role layout gives to the pages of the role: they render only once the manifest is loaded. */
export interface RoleOutletContext {
  readonly manifest: Manifest;
  /** Tells the manifests apart: a page that keeps state built from the manifest starts afresh with another hash. */
  readonly hash: string;
}

export function useRoleOutlet(): RoleOutletContext {
  return useOutletContext<RoleOutletContext>();
}
