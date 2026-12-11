import { describe, expect, it } from "vitest";

import {
  formatDivision,
  formatOperationDuration,
  formatStartDateTime,
  formatStartTime,
  formatStepCount,
  formatStepKind,
  startDate,
} from "@/features/operations/utils/format-operation";
import { STARTED_AT } from "@/testing/build-operations";

describe("formatOperationDuration", () => {
  it("writes tenths of a millisecond, whole milliseconds and hundredths of a second by the size", () => {
    expect(formatOperationDuration(0.00042)).toBe("0.4 ms");
    expect(formatOperationDuration(0.0123)).toBe("12 ms");
    expect(formatOperationDuration(1.2391)).toBe("1.24 s");
  });
});

describe("formatStartTime", () => {
  it("writes the time of day in the time zone of the browser to the millisecond", () => {
    expect(formatStartTime(startDate(STARTED_AT))).toBe("14:03:21.123");
  });
});

describe("formatStartDateTime", () => {
  it("writes the date and the time of day in the time zone of the browser to the millisecond", () => {
    expect(formatStartDateTime(startDate(STARTED_AT))).toBe("11 Dec 2026, 14:03:21.123");
  });
});

describe("formatDivision", () => {
  it("writes 0 bare, a fraction of a second in milliseconds and the rest in seconds, without trailing zeros", () => {
    expect(formatDivision(0)).toBe("0");
    expect(formatDivision(0.0002)).toBe("0.2 ms");
    expect(formatDivision(0.1 * 3)).toBe("300 ms");
    expect(formatDivision(1.5)).toBe("1.5 s");
    expect(formatDivision(2)).toBe("2 s");
  });
});

describe("formatStepCount", () => {
  it("adds the dropped steps only when there are some", () => {
    expect(formatStepCount(5, 0)).toBe("5");
    expect(formatStepCount(1000, 12)).toBe("1000 +12 dropped");
  });
});

describe("formatStepKind", () => {
  it("writes the kind of a step with spaces", () => {
    expect(formatStepKind("message_middleware")).toBe("message middleware");
  });
});
