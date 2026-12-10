import { Suspense } from "react";
import { Outlet, useLocation } from "react-router";

import { type RoleLayoutContext, type RoleOutletContext, useRoleLayout } from "@/app/routes/role-outlet";
import type { RoleRef } from "@/config/paths";
import { ManifestLinksContext } from "@/entities/manifest/hooks/manifest-links";
import { useManifest } from "@/entities/manifest/manifest-context";
import { shortHash } from "@/entities/manifest/manifest-hash";
import { RegistryConnecting } from "@/entities/registry/components/registry-connecting";
import { findRole } from "@/entities/registry/registry-tree";
import { useRegistry } from "@/entities/registry/registry-context";
import { ManifestSwitcher } from "@/features/role-manifest/components/manifest-switcher";
import { RoleHeading } from "@/features/role-manifest/components/role-heading";
import { RoleStatus } from "@/features/role-manifest/components/role-status";
import { RoleTabs } from "@/features/role-manifest/components/role-tabs";
import { useManifestHash } from "@/features/role-manifest/hooks/use-manifest-hash";
import { useRevealAnchor } from "@/hooks/use-reveal-anchor";
import { useRoleRef } from "@/hooks/use-role-ref";

/**
 * The layout of the tabs of a role: the heading, the tabs and the manifest the pages show, pinned while the tabs change.
 *
 * The router keeps the layout mounted when only the role in the path changes, so the key starts each role afresh:
 * the pinned manifest belongs to one role.
 */
export function RoleLayout() {
  const roleRef = useRoleRef();
  return <RolePage key={JSON.stringify(roleRef)} roleRef={roleRef} />;
}

function RolePage({ roleRef }: { roleRef: RoleRef }) {
  const { snapshot } = useRegistry();
  const role = snapshot === null ? undefined : findRole(snapshot.registry, roleRef);
  const hash = useManifestHash(role);
  const { search } = useLocation();
  return (
    <ManifestLinksContext value={{ role: roleRef, search }}>
      <div className="flex flex-col gap-6">
        <RoleHeading roleRef={roleRef} />
        <RoleTabs />
        {snapshot === null ? <RegistryConnecting /> : <Outlet context={{ role, hash } satisfies RoleLayoutContext} />}
      </div>
    </ManifestLinksContext>
  );
}

/**
 * The layout of the pages of the role over its code: picks the manifest, loads it and tells when its code no longer
 * runs. The load of the role belongs to its processes, not to its code, so it is not under this layout.
 */
export function ManifestLayout() {
  const { role, hash } = useRoleLayout();
  return (
    <>
      {role !== undefined && role.manifests.length > 1 && <ManifestSwitcher role={role} shownHash={hash} />}
      <RoleStatus role={role} shownHash={hash} />
      {hash !== null && (
        <Suspense fallback={<p className="text-muted-foreground">Loading the manifest…</p>}>
          <ManifestPages hash={hash} />
        </Suspense>
      )}
    </>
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
