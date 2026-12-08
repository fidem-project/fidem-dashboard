/** The heading of a page, and the same text as the title of the browser tab: React puts it into the head. */
export function PageHeading({ title }: { title: string }) {
  return (
    <>
      <title>{`${title} — fidem dashboard`}</title>
      <h1 className="text-2xl font-semibold">{title}</h1>
    </>
  );
}
