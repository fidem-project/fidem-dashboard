import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";

const AGENT_DOCS_URL = "https://github.com/fidem-project/fidem#дашборд";

export function NoApplications() {
  return (
    <Empty className="border">
      <EmptyHeader>
        <EmptyTitle>No applications connected</EmptyTitle>
        <EmptyDescription>
          Start a process of an application with <code>DASHBOARD_URL</code> and <code>DASHBOARD_TOKEN</code>, as the{" "}
          <a href={AGENT_DOCS_URL}>dashboard section of the fidem README</a> describes.
        </EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}
