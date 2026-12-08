import type { ReactNode } from "react";
import { Link } from "react-router";

import { manifestSearch } from "@/config/paths";
import { shortHash } from "@/entities/manifest/manifest-hash";
import { defaultManifestHash } from "@/entities/registry/registry-tree";
import type { Role } from "@/protocol.gen";

/**
 * Tells that the shown code no longer runs: the role is gone from the registry, or its instances run other code.
 *
 * The status region stays in the page while empty, so screen readers announce the text once it appears.
 */
export function RoleStatus({ role, shownHash }: { role: Role | undefined; shownHash: string | null }) {
  const runsShownHash = role?.manifests.some((manifest) => manifest.hash === shownHash) ?? false;
  return (
    <div role="status" className="empty:hidden">
      {role === undefined && (
        <StatusMessage>
          This role is not running.{" "}
          <Link to="/" className="underline underline-offset-4">
            Back to applications
          </Link>
        </StatusMessage>
      )}
      {role !== undefined && shownHash !== null && !runsShownHash && (
        <StatusMessage>
          No instances run this manifest anymore. <DefaultManifestLink role={role} />
        </StatusMessage>
      )}
    </div>
  );
}

function StatusMessage({ children }: { children: ReactNode }) {
  return <p className="border-destructive/50 text-destructive rounded-lg border px-4 py-3">{children}</p>;
}

/** A role in the registry has a manifest: the registry has no role without instances. */
function DefaultManifestLink({ role }: { role: Role }) {
  const defaultHash = defaultManifestHash(role);
  if (defaultHash === undefined) {
    return null;
  }
  return (
    <Link to={{ search: manifestSearch(defaultHash) }} className="underline underline-offset-4">
      Open the running manifest {shortHash(defaultHash)}
    </Link>
  );
}
