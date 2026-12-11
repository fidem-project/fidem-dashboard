import { describe, expect, it } from "vitest";

import { matchesFilters, readFilters, writeFilters } from "@/features/operations/utils/operation-filters";
import { buildOperationSummary, runningOperation } from "@/testing/build-operations";

describe("readFilters", () => {
  it("reads the status and the operation of the query", () => {
    expect(readFilters(new URLSearchParams("status=failed&operation=transfer"))).toEqual({
      status: "failed",
      operation: "transfer",
    });
  });

  it("filters nothing without the parameters and with an unknown status", () => {
    expect(readFilters(new URLSearchParams())).toEqual({ status: "all", operation: null });
    expect(readFilters(new URLSearchParams("status=cancelled"))).toEqual({ status: "all", operation: null });
  });
});

describe("writeFilters", () => {
  it("writes the filters and keeps the other parameters", () => {
    const search = writeFilters(new URLSearchParams("tab=x"), { status: "running", operation: "balance" });

    expect(search.toString()).toBe("tab=x&status=running&operation=balance");
  });

  it("leaves out the filters of everything", () => {
    const search = writeFilters(new URLSearchParams("status=failed&operation=balance"), {
      status: "all",
      operation: null,
    });

    expect(search.toString()).toBe("");
  });
});

describe("matchesFilters", () => {
  it("matches the running operations by Running", () => {
    expect(matchesFilters(runningOperation(1), { status: "running", operation: null })).toBe(true);
    expect(matchesFilters(buildOperationSummary(1), { status: "running", operation: null })).toBe(false);
  });

  it("matches the failed operations but not the cancelled ones by Failed", () => {
    const filters = { status: "failed", operation: null } as const;

    expect(matchesFilters(buildOperationSummary(1, { status: "failed" }), filters)).toBe(true);
    expect(matchesFilters(buildOperationSummary(1, { status: "cancelled" }), filters)).toBe(false);
  });

  it("matches the operations of any kind with the name", () => {
    const filters = { status: "all", operation: "balance" } as const;

    expect(matchesFilters(buildOperationSummary(1, { name: "balance" }), filters)).toBe(true);
    expect(matchesFilters(buildOperationSummary(1, { name: "balance", kind: "query_handler" }), filters)).toBe(true);
    expect(matchesFilters(buildOperationSummary(1, { name: "transfer" }), filters)).toBe(false);
  });
});
