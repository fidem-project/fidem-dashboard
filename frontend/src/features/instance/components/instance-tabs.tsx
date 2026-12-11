import { TabLink, TabLinks } from "@/components/tab-links";
import { instanceOperationsPath, instancePath, type RoleRef } from "@/config/paths";

/** The views of the instance. The link of the operations drops their filters: the list opens whole. */
export function InstanceTabs({ roleRef, instanceId }: { roleRef: RoleRef; instanceId: string }) {
  return (
    <TabLinks label="Instance views">
      <TabLink to={instancePath(roleRef, instanceId)}>Load</TabLink>
      <TabLink to={instanceOperationsPath(roleRef, instanceId)}>Operations</TabLink>
    </TabLinks>
  );
}
