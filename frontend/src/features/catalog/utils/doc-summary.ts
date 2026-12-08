/** The first line of the docstring, which Python style makes its summary; `null` without a docstring. */
export function docSummary(doc: string | null): string | null {
  const firstLine = doc?.trimStart().split("\n", 1)[0]?.trimEnd();
  return firstLine === undefined || firstLine === "" ? null : firstLine;
}
