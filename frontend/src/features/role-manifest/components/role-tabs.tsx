import type { ReactNode } from "react";
import { NavLink, type To } from "react-router";

import { dependencyGraphPath, executionGraphPath, loadPath, rolePath } from "@/config/paths";
import { useManifestLinks } from "@/entities/manifest/hooks/manifest-links";

/** The views of the role, on the manifest of the current page. The link of the shown view is marked as the current page. */
export function RoleTabs() {
  const { role, search } = useManifestLinks();
  return (
    <nav aria-label="Role views">
      <ul role="list" className="flex gap-6 border-b">
        <li>
          <Tab to={{ pathname: rolePath(role), search }}>Catalog</Tab>
        </li>
        <li>
          <Tab to={{ pathname: executionGraphPath(role), search }}>Execution graph</Tab>
        </li>
        <li>
          <Tab to={{ pathname: dependencyGraphPath(role), search }}>DI graph</Tab>
        </li>
        <li>
          <Tab to={{ pathname: loadPath(role), search }}>Load</Tab>
        </li>
      </ul>
    </nav>
  );
}

/** `end`: the catalog is the parent path of every page of the role, but only the catalog itself is its tab. */
function Tab({ to, children }: { to: To; children: ReactNode }) {
  return (
    <NavLink
      to={to}
      end
      className="text-muted-foreground hover:text-foreground aria-[current=page]:border-foreground aria-[current=page]:text-foreground -mb-px inline-block border-b-2 border-transparent pb-2 text-sm font-medium"
    >
      {children}
    </NavLink>
  );
}
