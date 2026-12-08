import { Preformatted } from "@/components/preformatted";

/** The JSON Schema of a type, or why the serializer has none. */
export function JsonSchema({
  schema,
  error,
}: {
  schema: Readonly<Record<string, unknown>> | null;
  error: string | null;
}) {
  if (schema === null) {
    return <p className="text-muted-foreground">No schema: {error}</p>;
  }
  return <Preformatted>{JSON.stringify(schema, null, 2)}</Preformatted>;
}
