import { Link } from "react-router";

import { PageHeading } from "@/components/page-heading";

export function NotFound() {
  return (
    <>
      <PageHeading title="Page not found" />
      <p className="mt-2">
        <Link to="/" className="underline underline-offset-4">
          Back to applications
        </Link>
      </p>
    </>
  );
}
