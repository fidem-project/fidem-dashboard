import { useParams } from "react-router";

import type { RoleRef } from "@/config/paths";

/** The role of the address: the routes of the role and of its instances have all three parameters in their paths. */
export function useRoleRef(): RoleRef {
  const { app, version, role } = useParams();
  if (app === undefined || version === undefined || role === undefined) {
    throw new Error("useRoleRef must be used by a route with the role in its path");
  }
  return { app, version, role };
}
