import type { ReactNode } from "react";
import { Link } from "react-router";

import type { RoleRef } from "@/config/paths";

/** The way back from a page of the role: the applications, the application and the version, then the given crumbs. */
export function RoleBreadcrumbs({ roleRef, children }: { roleRef: RoleRef; children?: ReactNode }) {
  return (
    <nav aria-label="Breadcrumbs">
      <ol className="text-muted-foreground flex flex-wrap gap-x-2 text-sm">
        <Crumb>
          <Link to="/" className="underline underline-offset-4">
            Applications
          </Link>
        </Crumb>
        <Crumb>{roleRef.app}</Crumb>
        <Crumb>{roleRef.version}</Crumb>
        {children}
      </ol>
    </nav>
  );
}

/** One step of the way back, after a slash. */
export function Crumb({ children }: { children: ReactNode }) {
  return <li className="not-first:before:mr-2 not-first:before:content-['/']">{children}</li>;
}
