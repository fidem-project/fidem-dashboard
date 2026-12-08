/** Text that keeps its line breaks and indents: a docstring or JSON. A long line scrolls instead of widening the page. */
export function Preformatted({ children }: { children: string }) {
  return <pre className="bg-muted overflow-x-auto rounded-md p-3 text-sm">{children}</pre>;
}
