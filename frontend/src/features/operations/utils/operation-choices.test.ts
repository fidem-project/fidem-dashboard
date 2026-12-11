import { describe, expect, it } from "vitest";

import { listChoices, manifestChoices } from "@/features/operations/utils/operation-choices";
import { buildCommand, buildEvent, buildEventHandler, buildManifest, buildQuery } from "@/testing/build-manifest";
import { buildOperationSummary, runningOperation } from "@/testing/build-operations";

describe("manifestChoices", () => {
  it("offers the commands, the queries and the handlers of events of the manifest by kind, in its order", () => {
    const manifest = buildManifest({
      commands: [buildCommand("deposit"), buildCommand("transfer")],
      queries: [buildQuery("balance")],
      events: [
        buildEvent("deposit_made", { handlers: [buildEventHandler("notify")] }),
        buildEvent("transfer_made", { handlers: [buildEventHandler("notify"), buildEventHandler("record")] }),
      ],
    });

    expect(manifestChoices(manifest)).toEqual([
      { kind: "command_handler", names: ["deposit", "transfer"] },
      { kind: "query_handler", names: ["balance"] },
      { kind: "event_handler", names: ["deposit_made.notify", "transfer_made.notify", "transfer_made.record"] },
    ]);
  });

  it("leaves out the kinds without operations and a name repeated in a later kind", () => {
    const manifest = buildManifest({ commands: [buildCommand("balance")], queries: [buildQuery("balance")] });

    expect(manifestChoices(manifest)).toEqual([{ kind: "command_handler", names: ["balance"] }]);
  });
});

describe("listChoices", () => {
  it("offers each name of the list once, by kind and by name", () => {
    const operations = [
      buildOperationSummary(1, { name: "transfer" }),
      runningOperation(2, { name: "deposit" }),
      buildOperationSummary(3, { name: "transfer" }),
      buildOperationSummary(4, { name: "transfer_made.notify", kind: "event_handler" }),
    ];

    expect(listChoices(operations)).toEqual([
      { kind: "command_handler", names: ["deposit", "transfer"] },
      { kind: "event_handler", names: ["transfer_made.notify"] },
    ]);
  });
});
