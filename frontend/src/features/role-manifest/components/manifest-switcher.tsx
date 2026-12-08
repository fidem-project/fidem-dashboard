import { Link } from "react-router";

import { Badge } from "@/components/ui/badge";
import { manifestSearch } from "@/config/paths";
import { shortHash } from "@/entities/manifest/manifest-hash";
import { formatInstanceCount } from "@/entities/registry/instance-count";
import { defaultManifestHash } from "@/entities/registry/registry-tree";
import type { Role } from "@/protocol.gen";

/**
 * The manifests of a role whose instances run different code, the default one first. A choice goes into the address,
 * so the page keeps it on reload and in a shared link.
 */
export function ManifestSwitcher({ role, shownHash }: { role: Role; shownHash: string | null }) {
  const defaultHash = defaultManifestHash(role);
  return (
    <nav aria-label="Manifests" className="flex flex-col gap-2">
      <p className="font-medium">Instances run different code</p>
      <ul role="list" className="flex flex-wrap gap-2">
        {role.manifests.map((manifest) => (
          <li key={manifest.hash}>
            <Link
              to={{ search: manifestSearch(manifest.hash) }}
              title={manifest.hash}
              aria-current={manifest.hash === shownHash ? "page" : undefined}
              className="hover:bg-muted aria-[current=page]:border-primary flex items-center gap-2 rounded-lg border px-3 py-1.5"
            >
              <code className="font-mono">{shortHash(manifest.hash)}</code>
              <span className="text-muted-foreground">· {formatInstanceCount(manifest.instances.length)}</span>
              {manifest.hash === defaultHash && <Badge variant="secondary">default</Badge>}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
