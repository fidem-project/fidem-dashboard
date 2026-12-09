import type { ReactNode } from "react";

/**
 * The region of the status messages of a page. It stays in the page while empty, so screen readers announce a message
 * once it appears.
 */
export function StatusRegion({ children }: { children: ReactNode }) {
  return (
    <div role="status" className="empty:hidden">
      {children}
    </div>
  );
}

/** A warning that what the page shows no longer runs. */
export function StatusMessage({ children }: { children: ReactNode }) {
  return <p className="border-destructive/50 text-destructive rounded-lg border px-4 py-3">{children}</p>;
}
