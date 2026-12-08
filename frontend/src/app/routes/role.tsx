import { Suspense } from "react";
import { Outlet, useLocation, useParams } from "react-router";

import type { RoleOutletContext } from "@/app/routes/role-outlet";
import type { RoleRef } from "@/config/paths";
import { ManifestLinksContext } from "@/entities/manifest/hooks/manifest-links";
import { useManifest } from "@/entities/manifest/manifest-context";
import { shortHash } from "@/entities/manifest/manifest-hash";
import { findRole } from "@/entities/registry/registry-tree";
import { useRegistry } from "@/entities/registry/registry-context";
import { ManifestSwitcher } from "@/features/role-manifest/components/manifest-switcher";
import { RoleHeading } from "@/features/role-manifest/components/role-heading";
import { RoleStatus } from "@/features/role-manifest/components/role-status";
import { RoleTabs } from "@/features/role-manifest/components/role-tabs";
import { useManifestHash } from "@/features/role-manifest/hooks/use-manifest-hash";
import { useRevealAnchor } from "@/hooks/use-reveal-anchor";

/**
 * The layout of the pages of a role: picks the manifest, loads it and tells when its code no longer runs.
 *
 * The router keeps the layout mounted when only the role in the path changes, so the key starts each role afresh:
 * the pinned manifest belongs to one role.
 */
export function RoleLayout() {
  const roleRef = useRoleRef();
  return <RolePage key={JSON.stringify(roleRef)} roleRef={roleRef} />;
}

function RolePage({ roleRef }: { roleRef: RoleRef }) {
  const { snapshot, subscribeError } = useRegistry();
  const role = snapshot === null ? undefined : findRole(snapshot.registry, roleRef);
  const hash = useManifestHash(role);
  const { search } = useLocation();
  return (
    <ManifestLinksContext value={{ role: roleRef, search }}>
      <div className="flex flex-col gap-6">
        <RoleHeading roleRef={roleRef} />
        <RoleTabs />
        {snapshot === null ? (
          subscribeError === null && <p className="text-muted-foreground">Connecting…</p>
        ) : (
          <>
            {role !== undefined && role.manifests.length > 1 && <ManifestSwitcher role={role} shownHash={hash} />}
            <RoleStatus role={role} shownHash={hash} />
            {hash !== null && (
              <Suspense fallback={<p className="text-muted-foreground">Loading the manifest…</p>}>
                <ManifestPages hash={hash} />
              </Suspense>
            )}
          </>
        )}
      </div>
    </ManifestLinksContext>
  );
}

/**
 * The page of the role over the loaded manifest, or why the manifest is missing. It mounts only once the manifest is
 * loaded, so the anchor of the address is revealed after the page has rendered its elements.
 */
function ManifestPages({ hash }: { hash: string }) {
  const result = useManifest(hash);
  useRevealAnchor();
  switch (result.kind) {
    case "loaded":
      return <Outlet context={{ manifest: result.manifest, hash } satisfies RoleOutletContext} />;
    case "not-found":
      return <p>The server has no manifest {shortHash(hash)}: no instance runs it.</p>;
    case "failed":
      return <p className="text-destructive">Manifest unavailable: {result.message}</p>;
  }
}

/** The route of the layout has all three parameters in its path. */
function useRoleRef(): RoleRef {
  const { app, version, role } = useParams();
  if (app === undefined || version === undefined || role === undefined) {
    throw new Error("RoleLayout must be rendered by the route of a role");
  }
  return { app, version, role };
}
