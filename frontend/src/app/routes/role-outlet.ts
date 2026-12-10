import { useOutletContext } from "react-router";

import type { Manifest, Role } from "@/protocol.gen";

/** What the role layout gives to its tabs once the first snapshot of the registry has come. */
export interface RoleLayoutContext {
  /** The role in the last snapshot, `undefined` when it is not running. */
  readonly role: Role | undefined;
  /** The manifest the pages show: from the address, otherwise the pinned default; `null` until it is known. */
  readonly hash: string | null;
}

export function useRoleLayout(): RoleLayoutContext {
  return useOutletContext<RoleLayoutContext>();
}

/** What the manifest layout gives to the pages of the role: they render only once the manifest is loaded. */
export interface RoleOutletContext {
  readonly manifest: Manifest;
  /** Tells the manifests apart: a page that keeps state built from the manifest starts afresh with another hash. */
  readonly hash: string;
}

export function useRoleOutlet(): RoleOutletContext {
  return useOutletContext<RoleOutletContext>();
}
