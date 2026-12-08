import type { ReactNode } from "react";

/**
 * The heading of a page, and the same text as the title of the browser tab: React puts it into the head. The heading
 * may show the title as something else, such as a link.
 */
export function PageHeading({ title, children = title }: { title: string; children?: ReactNode }) {
  return (
    <>
      <title>{`${title} — fidem dashboard`}</title>
      <h1 className="text-2xl font-semibold">{children}</h1>
    </>
  );
}
