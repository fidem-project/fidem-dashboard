import type { ReactNode } from "react";
import { NavLink, type To } from "react-router";

/** The links of the views of a page, as tabs: the link of the shown view is marked as the current page. */
export function TabLinks({ label, children }: { label: string; children: ReactNode }) {
  return (
    <nav aria-label={label}>
      <ul role="list" className="flex gap-6 border-b">
        {children}
      </ul>
    </nav>
  );
}

/** `end`: the first view is usually the parent path of the others, but only the view itself is its tab. */
export function TabLink({ to, children }: { to: To; children: ReactNode }) {
  return (
    <li>
      <NavLink
        to={to}
        end
        className="text-muted-foreground hover:text-foreground aria-[current=page]:border-foreground aria-[current=page]:text-foreground -mb-px inline-block border-b-2 border-transparent pb-2 text-sm font-medium"
      >
        {children}
      </NavLink>
    </li>
  );
}
