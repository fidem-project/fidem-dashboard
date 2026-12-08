import { useParams } from "react-router";

import { PageHeading } from "@/components/page-heading";

/** Shows which page a route opens and with which parameters, until the page itself is written. */
export function RouteStub({ title }: { title: string }) {
  const path = Object.values(useParams()).join(" / ");
  return (
    <>
      <PageHeading title={title} />
      {path !== "" && <p className="text-muted-foreground mt-2">{path}</p>}
    </>
  );
}
