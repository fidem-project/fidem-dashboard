/**
 * The anchor of a handler on the page of its event: `#handler-record_activity`. Other pages link to a handler by it, so
 * its form is a contract of the page.
 */
export function handlerAnchorId(name: string): string {
  return `handler-${name}`;
}
