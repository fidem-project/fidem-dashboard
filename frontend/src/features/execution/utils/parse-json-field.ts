import { isJsonObject, parseExactJson } from "@/lib/exact-json";

/** The value of a field with JSON, or why its text is not one. */
export type ParsedField<ValueT> =
  { readonly ok: true; readonly value: ValueT } | { readonly ok: false; readonly error: string };

export function parseInput(text: string): ParsedField<unknown> {
  try {
    return { ok: true, value: parseExactJson(text) };
  } catch (error) {
    if (!(error instanceof SyntaxError)) {
      throw error;
    }
    return { ok: false, error: `Not JSON: ${error.message}` };
  }
}

/** The agent takes a message only as an object. */
export function parseMessage(text: string): ParsedField<Record<string, unknown>> {
  const parsed = parseInput(text);
  if (!parsed.ok) {
    return parsed;
  }
  return isJsonObject(parsed.value)
    ? { ok: true, value: parsed.value }
    : { ok: false, error: "The message must be a JSON object." };
}
