import { findByName } from "@/entities/manifest/utils/find-by-name";

/** The declaration the test needs from a fixture: a missing one is an error in the test itself. */
export function getByName<T extends { readonly name: string }>(declarations: readonly T[], name: string): T {
  const declaration = findByName(declarations, name);
  if (declaration === undefined) {
    throw new Error(`No declaration ${name}`);
  }
  return declaration;
}
