import { useRoleLayout } from "@/app/routes/role-outlet";
import { RoleLoadView } from "@/features/load/components/role-load-view";
import { RoleStatus } from "@/features/role-manifest/components/role-status";

/**
 * The load tab of the role. It shows no manifest, so it tells only that the role is not running; the hash leads the
 * names of the operations to the manifest of the other tabs.
 */
export function RoleLoadRoute() {
  const { role, hash } = useRoleLayout();
  return (
    <>
      <RoleStatus role={role} shownHash={null} />
      <RoleLoadView role={role} hash={hash} />
    </>
  );
}
