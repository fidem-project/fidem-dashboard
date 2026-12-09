import { PageHeading } from "@/components/page-heading";
import { RegistryConnecting } from "@/entities/registry/components/registry-connecting";
import { useRegistry } from "@/entities/registry/registry-context";
import { ApplicationList } from "@/features/applications/components/application-list";
import { NoApplications } from "@/features/applications/components/no-applications";
import { useNow } from "@/features/applications/hooks/use-now";
import { AGE_UNIT_MS } from "@/features/applications/utils/instance-age";

export function Applications() {
  const { connection, snapshot, subscribeError } = useRegistry();
  const now = useNow(AGE_UNIT_MS);
  // The last snapshot stays on the page while the connection is lost, dimmed: its instances may be gone.
  const isStale = connection !== "connected" || subscribeError !== null;
  return (
    <>
      <PageHeading title="Applications" />
      <div className="mt-6">
        {snapshot === null ? (
          <RegistryConnecting />
        ) : snapshot.registry.applications.length === 0 ? (
          <NoApplications />
        ) : (
          <div className={isStale ? "opacity-60" : undefined}>
            <ApplicationList applications={snapshot.registry.applications} now={now} />
          </div>
        )}
      </div>
    </>
  );
}
