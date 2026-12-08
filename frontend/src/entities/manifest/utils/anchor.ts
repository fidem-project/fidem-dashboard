import type { PagedDeclaration } from "@/config/paths";

/** The kinds of the entries of the catalog, as they appear in their anchors. */
export type EntryKind =
  PagedDeclaration | "guard" | "input" | "message-middleware" | "effect-middleware" | "dependency";

/**
 * The anchor of an entry of the catalog: `#dependency-db`. The pages of the role link to the entries by it, so its form
 * is a contract of the catalog.
 */
export function anchorId(kind: EntryKind, name: string): string {
  return `${kind}-${name}`;
}

/**
 * The anchor of a handler on the page of its event: `#handler-record_activity`. Other pages link to a handler by it, so
 * its form is a contract of the page.
 */
export function handlerAnchorId(name: string): string {
  return `handler-${name}`;
}
