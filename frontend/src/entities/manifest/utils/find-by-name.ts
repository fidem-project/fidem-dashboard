/** The declaration with the name: names are unique within a kind of declarations of a manifest. */
export function findByName<T extends { readonly name: string }>(entries: readonly T[], name: string): T | undefined {
  return entries.find((entry) => entry.name === name);
}
