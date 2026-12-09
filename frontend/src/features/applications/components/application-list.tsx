import { TriangleAlert } from "lucide-react";
import { Link } from "react-router";

import { HeadedSection } from "@/components/headed-section";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { manifestSearch, rolePath } from "@/config/paths";
import { shortHash } from "@/entities/manifest/manifest-hash";
import { formatInstanceCount } from "@/entities/registry/instance-count";
import { InstanceList } from "@/features/applications/components/instance-list";
import type { Application, Role, Version } from "@/protocol.gen";

/** The tree of the registry: application → version → role → instances, in the order of the snapshot. */
export function ApplicationList({ applications, now }: { applications: readonly Application[]; now: number }) {
  return (
    <div className="flex flex-col gap-8">
      {applications.map((application) => (
        <ApplicationSection key={application.name} application={application} now={now} />
      ))}
    </div>
  );
}

function ApplicationSection({ application, now }: { application: Application; now: number }) {
  return (
    <HeadedSection title={application.name}>
      <div className="grid gap-4 lg:grid-cols-2">
        {application.versions.map((version) => (
          <VersionCard key={version.version} app={application.name} version={version} now={now} />
        ))}
      </div>
    </HeadedSection>
  );
}

function VersionCard({ app, version, now }: { app: string; version: Version; now: number }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h3>Version {version.version}</h3>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <ul role="list" className="flex flex-col gap-4">
          {version.roles.map((role) => (
            <li key={role.name} className="flex flex-col gap-2">
              <RoleItem app={app} version={version.version} role={role} now={now} />
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

/** More than one manifest means the instances of the role run different code: each group gets its hash. */
function RoleItem({ app, version, role, now }: { app: string; version: string; role: Role; now: number }) {
  const roleRef = { app, version, role: role.name };
  const instanceCount = role.manifests.reduce((count, manifest) => count + manifest.instances.length, 0);
  const runsDifferentCode = role.manifests.length > 1;
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Link to={rolePath(roleRef)} className="font-medium underline underline-offset-4">
          {role.name}
        </Link>
        <span className="text-muted-foreground">{formatInstanceCount(instanceCount)}</span>
        {runsDifferentCode && (
          <Badge variant="destructive">
            <TriangleAlert aria-hidden />
            Instances run different code
          </Badge>
        )}
      </div>
      {role.manifests.map((manifest) => (
        <div key={manifest.hash} className="flex flex-col gap-1">
          {runsDifferentCode && (
            <p>
              Manifest{" "}
              <Link
                to={{ pathname: rolePath(roleRef), search: manifestSearch(manifest.hash) }}
                title={manifest.hash}
                className="font-mono underline underline-offset-4"
              >
                {shortHash(manifest.hash)}
              </Link>
              <span className="text-muted-foreground"> · {formatInstanceCount(manifest.instances.length)}</span>
            </p>
          )}
          <InstanceList roleRef={roleRef} instances={manifest.instances} now={now} />
        </div>
      ))}
    </>
  );
}
