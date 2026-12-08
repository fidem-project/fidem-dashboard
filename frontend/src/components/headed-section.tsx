import { createContext, use, useId, type ReactNode } from "react";

/** The headings of sections by depth: the page heading is `h1`, so the outer sections start at `h2`. */
const HEADINGS = [
  { tag: "h2", className: "text-xl font-semibold" },
  { tag: "h3", className: "text-lg font-semibold" },
] as const;

/** The heading of every deeper section. */
const DEEPEST_HEADING = { tag: "h4", className: "font-semibold" } as const;

/** How many sections enclose the current one: a section takes the heading of its depth, so the outline follows nesting. */
const SectionDepthContext = createContext(0);

/** A section of a page named by its heading, which screen readers list as a region. */
export function HeadedSection({ title, id, children }: { title: ReactNode; id?: string; children: ReactNode }) {
  const headingId = useId();
  const depth = use(SectionDepthContext);
  const { tag: Heading, className } = HEADINGS[depth] ?? DEEPEST_HEADING;
  return (
    <section id={id} aria-labelledby={headingId} className="flex flex-col gap-4">
      <Heading id={headingId} className={className}>
        {title}
      </Heading>
      <SectionDepthContext value={depth + 1}>{children}</SectionDepthContext>
    </section>
  );
}
