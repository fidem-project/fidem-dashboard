import { isJsonObject } from "@/lib/exact-json";

type JsonSchema = Readonly<Record<string, unknown>>;

/** The JSON to start a message from: its fields with values to replace. A message is an object whatever its schema. */
export function messageSkeleton(schema: JsonSchema | null): string {
  const skeleton = schema === null ? {} : skeletonOf(schema, schema, []);
  return formatSkeleton(isJsonObject(skeleton) ? skeleton : {});
}

/** The JSON to start an input of guards from. */
export function inputSkeleton(schema: JsonSchema | null): string {
  return formatSkeleton(schema === null ? {} : skeletonOf(schema, schema, []));
}

function formatSkeleton(skeleton: unknown): string {
  return JSON.stringify(skeleton, null, 2);
}

/**
 * A value the schema of the serializer describes, `null` where the schema says nothing this function knows.
 *
 * @param root The schema the references are resolved in.
 * @param openRefs The references on the way from the root: one of them again is a recursive type.
 */
function skeletonOf(schema: unknown, root: JsonSchema, openRefs: readonly string[]): unknown {
  if (!isJsonObject(schema)) {
    return null;
  }
  if ("default" in schema) {
    return schema.default;
  }
  if (typeof schema.$ref === "string") {
    return openRefs.includes(schema.$ref)
      ? null
      : skeletonOf(resolveRef(root, schema.$ref), root, [...openRefs, schema.$ref]);
  }
  if ("const" in schema) {
    return schema.const;
  }
  if (Array.isArray(schema.enum)) {
    return schema.enum[0];
  }
  const variants = schema.anyOf ?? schema.oneOf;
  if (Array.isArray(variants)) {
    return skeletonOf(
      variants.find((variant) => !isNullSchema(variant)),
      root,
      openRefs,
    );
  }
  switch (schemaType(schema)) {
    case "string":
      return "";
    case "integer":
    case "number":
      return 0;
    case "boolean":
      return false;
    case "array":
      return [];
    case "object":
      return objectSkeleton(schema, root, openRefs);
    default:
      return null;
  }
}

/** The required fields and the optional ones with a default: an optional field without one is left out. */
function objectSkeleton(schema: JsonSchema, root: JsonSchema, openRefs: readonly string[]): Record<string, unknown> {
  const properties = isJsonObject(schema.properties) ? Object.entries(schema.properties) : [];
  const required: readonly unknown[] = Array.isArray(schema.required) ? schema.required : [];
  return Object.fromEntries(
    properties
      .filter(([name, property]) => required.includes(name) || (isJsonObject(property) && "default" in property))
      .map(([name, property]) => [name, skeletonOf(property, root, openRefs)]),
  );
}

/** The type of the schema, the first one other than `null` when it lists several. */
function schemaType({ type }: JsonSchema): unknown {
  return Array.isArray(type) ? type.find((candidate) => candidate !== "null") : type;
}

function isNullSchema(schema: unknown): boolean {
  return isJsonObject(schema) && schema.type === "null";
}

/**
 * The schema at a reference such as `#/$defs/Order`, `undefined` when the root has none. The serializers keep the
 * names of the definitions free of characters that a JSON Pointer escapes.
 */
function resolveRef(root: JsonSchema, ref: string): unknown {
  return ref
    .split("/")
    .slice(1)
    .reduce<unknown>((schema, token) => (isJsonObject(schema) ? schema[token] : undefined), root);
}
