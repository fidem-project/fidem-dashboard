import { describe, expect, it } from "vitest";

import { rejectedOutcome } from "@/features/execution/utils/execution-outcome";
import { ConnectionClosedError, RequestNotSentError } from "@/lib/rpc-client";

// The page turns the button off without a connection, so only a connection lost at the very press gets here.
describe("rejectedOutcome", () => {
  it("tells that nothing has run when the request has not left", () => {
    expect(rejectedOutcome(new RequestNotSentError()).kind).toBe("not-executed");
  });

  it("is unknown when the connection is lost after the request has left", () => {
    expect(rejectedOutcome(new ConnectionClosedError()).kind).toBe("unknown");
  });

  it("throws an error that is not of the request", () => {
    const error = new TypeError("A defect of the frontend");

    expect(() => rejectedOutcome(error)).toThrow(error);
  });
});
