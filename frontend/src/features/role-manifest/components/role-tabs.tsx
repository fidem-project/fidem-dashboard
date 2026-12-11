import { TabLink, TabLinks } from "@/components/tab-links";
import { dependencyGraphPath, executionGraphPath, loadPath, rolePath } from "@/config/paths";
import { useManifestLinks } from "@/entities/manifest/hooks/manifest-links";

/** The views of the role, on the manifest of the current page. */
export function RoleTabs() {
  const { role, search } = useManifestLinks();
  return (
    <TabLinks label="Role views">
      <TabLink to={{ pathname: rolePath(role), search }}>Catalog</TabLink>
      <TabLink to={{ pathname: executionGraphPath(role), search }}>Execution graph</TabLink>
      <TabLink to={{ pathname: dependencyGraphPath(role), search }}>DI graph</TabLink>
      <TabLink to={{ pathname: loadPath(role), search }}>Load</TabLink>
    </TabLinks>
  );
}
