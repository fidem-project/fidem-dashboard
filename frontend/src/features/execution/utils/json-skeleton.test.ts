import { describe, expect, it } from "vitest";

import { inputSkeleton, messageSkeleton } from "@/features/execution/utils/json-skeleton";
import { parseExactJson } from "@/lib/exact-json";
import { SHOP_MANIFEST } from "@/testing/fixtures/shop-manifest";
import { getByName } from "@/testing/by-name";

type JsonSchema = Record<string, unknown>;

/** The value the skeleton gives to a required field with the schema. */
function fieldSkeleton(field: JsonSchema, defs: Record<string, JsonSchema> = {}): unknown {
  const schema = { type: "object", properties: { field }, required: ["field"], $defs: defs };
  // The skeleton of an object schema is an object.
  return (JSON.parse(messageSkeleton(schema)) as { field: unknown }).field;
}

describe("messageSkeleton", () => {
  it.each<[string, JsonSchema, unknown]>([
    ["string", { type: "string" }, ""],
    ["integer", { type: "integer" }, 0],
    ["number", { type: "number" }, 0],
    ["boolean", { type: "boolean" }, false],
    ["array", { type: "array", items: { type: "string" } }, []],
    ["object without fields", { type: "object" }, {}],
    ["default", { type: "integer", default: 10 }, 10],
    ["enum", { enum: ["placed", "paid"] }, "placed"],
    ["const", { const: "card", type: "string" }, "card"],
    ["anyOf", { anyOf: [{ type: "null" }, { type: "string" }] }, ""],
    ["oneOf", { oneOf: [{ type: "number" }, { type: "string" }] }, 0],
    ["list of types", { type: ["null", "string"] }, ""],
    ["any value", {}, null],
    ["missing reference", { $ref: "#/$defs/Missing" }, null],
  ])("starts a field with the schema of %s", (_name, schema, expected) => {
    expect(fieldSkeleton(schema)).toEqual(expected);
  });

  it("leaves out an optional field unless it has a default", () => {
    const schema = {
      type: "object",
      properties: { note: { type: "string" }, limit: { type: "integer", default: 20 } },
    };

    expect(JSON.parse(messageSkeleton(schema))).toEqual({ limit: 20 });
  });

  it("keeps a large default exact", () => {
    const schema = parseExactJson('{"type":"object","properties":{"cursor":{"default":9223372036854775807}}}');

    // The text is an object.
    expect(messageSkeleton(schema as JsonSchema)).toContain('"cursor": 9223372036854775807');
  });

  it("stops at a type that contains itself", () => {
    const node = {
      type: "object",
      properties: { name: { type: "string" }, parent: { anyOf: [{ $ref: "#/$defs/Node" }, { type: "null" }] } },
      required: ["name", "parent"],
    };

    expect(fieldSkeleton({ $ref: "#/$defs/Node" }, { Node: node })).toEqual({ name: "", parent: null });
  });

  it("follows a reference in the root, as msgspec writes the schema", () => {
    const command = getByName(SHOP_MANIFEST.commands, "add_product");

    expect(JSON.parse(messageSkeleton(command.schema))).toEqual({
      product: { sku: "", name: "", price: "", stock: 0 },
    });
  });

  it("reads an object in the root, as pydantic writes the schema", () => {
    const schema = {
      $defs: {
        Amount: { anyOf: [{ exclusiveMinimum: 0, type: "number" }, { type: "string" }] },
        Email: { pattern: "^[^@\\s]+@[^@\\s]+$", type: "string" },
      },
      properties: { recipient_email: { $ref: "#/$defs/Email" }, amount: { $ref: "#/$defs/Amount" } },
      required: ["recipient_email", "amount"],
      title: "TransferCommand",
      type: "object",
    };

    expect(JSON.parse(messageSkeleton(schema))).toEqual({ recipient_email: "", amount: 0 });
  });

  it.each([null, {}, { type: "array" }])("is an empty object without a schema of an object: %j", (schema) => {
    expect(messageSkeleton(schema)).toBe("{}");
  });
});

describe("inputSkeleton", () => {
  it("keeps a value that is not an object", () => {
    expect(inputSkeleton({ type: "string" })).toBe('""');
  });

  it("is an empty object without a schema", () => {
    expect(inputSkeleton(null)).toBe("{}");
  });
});
