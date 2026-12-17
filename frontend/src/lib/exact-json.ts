/**
 * JSON with the integers kept exact: a number of JavaScript rounds those past 2^53, and a command with a rounded ID
 * would run on another object.
 */

/** A number with the text it has in JSON, which `JSON.stringify` writes as it is. */
interface RawJson {
  readonly rawJSON: string;
}

declare global {
  // The browsers have these since 2025, the `lib` of TypeScript does not yet.
  interface JSON {
    parse(
      text: string,
      reviver: (key: string, value: unknown, context: { readonly source?: string }) => unknown,
    ): unknown;
    rawJSON(text: string): RawJson;
    isRawJSON(value: unknown): value is RawJson;
  }
}

/** A number of JavaScript keeps shorter integers exact. */
const LONG_INTEGER = /(?<![\d.])\d{16}/;

/** Parses JSON, an integer that a number would round becomes `RawJson`. Throws `SyntaxError` as `JSON.parse` does. */
export function parseExactJson(text: string): unknown {
  // The reviver makes the parsing over ten times slower, and the client parses megabytes of metrics.
  if (!LONG_INTEGER.test(text)) {
    return JSON.parse(text);
  }
  return JSON.parse(text, (_key, value, { source }) =>
    typeof value === "number" && source !== undefined && isRoundedInteger(value, source) ? JSON.rawJSON(source) : value,
  );
}

/** Whether the parsed value is an object of JSON: neither an array, nor `null`, nor an exact number. */
export function isJsonObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value) && !JSON.isRawJSON(value);
}

function isRoundedInteger(value: number, source: string): boolean {
  return !Number.isSafeInteger(value) && /^-?\d+$/.test(source);
}
