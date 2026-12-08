import { useRoleOutlet } from "@/app/routes/role-outlet";
import { Catalog } from "@/features/catalog/components/catalog";

export function RoleCatalog() {
  const { roleRef, manifest } = useRoleOutlet();
  return <Catalog manifest={manifest} roleRef={roleRef} />;
}
