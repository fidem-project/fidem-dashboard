import { describe, expect, it } from "vitest";

import { isJsonObject, parseExactJson } from "@/lib/exact-json";

describe("parseExactJson", () => {
  it.each(["1234567890123456789", "9007199254740993", "-9007199254740993", "123456789012345678901234567890"])(
    "keeps the integer %s at any depth",
    (integer) => {
      const text = `{"id":${integer},"ids":[{"id":${integer}}]}`;

      expect(JSON.stringify(parseExactJson(text))).toBe(text);
    },
  );

  it("parses the other values as JSON.parse does", () => {
    const text = '{"a":1,"b":-1.5,"c":1e3,"d":"1234567890123456789","e":null,"f":[true]}';

    expect(parseExactJson(text)).toEqual({ a: 1, b: -1.5, c: 1000, d: "1234567890123456789", e: null, f: [true] });
  });

  it("throws SyntaxError on a text that is not JSON", () => {
    expect(() => parseExactJson("{")).toThrow(SyntaxError);
  });
});

describe("isJsonObject", () => {
  it("accepts an object", () => {
    expect(isJsonObject(parseExactJson("{}"))).toBe(true);
  });

  it.each(["[]", "null", '"text"', "1", "1234567890123456789"])("rejects %s", (text) => {
    expect(isJsonObject(parseExactJson(text))).toBe(false);
  });
});
