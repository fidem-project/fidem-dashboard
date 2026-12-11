import { describe, expect, it } from "vitest";

import { formatOperationDuration, formatStartTime, startDate } from "@/features/operations/utils/format-operation";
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
