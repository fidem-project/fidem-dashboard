import { cn } from "cn";
import type { ReactNode } from "react";

/** A heading of a column. A number column aligns to the end and keeps its gap at the start, as its cells do. */
export function HeaderCell({ isNumeric = false, children }: { isNumeric?: boolean; children: ReactNode }) {
  return (
    <th scope="col" className={cn("py-2 font-medium", isNumeric ? "ps-4 text-end" : "pe-4 text-start")}>
      {children}
    </th>
  );
}

/** A number, aligned with the numbers above and below it. */
export function NumberCell({ children }: { children: ReactNode }) {
  return <td className="py-2 ps-4 text-end whitespace-nowrap tabular-nums">{children}</td>;
}
