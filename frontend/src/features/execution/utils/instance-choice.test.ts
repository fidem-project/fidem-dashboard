import { afterEach, describe, expect, it, vi } from "vitest";

import { pickInstance } from "@/features/execution/utils/instance-choice";
import { buildRoleManifest } from "@/testing/build-registry";

const { instances } = buildRoleManifest("9f2c4e1a7b3d", ["web-1:41", "web-2:42"]);

afterEach(() => {
  vi.restoreAllMocks();
});

describe("pickInstance", () => {
  it.each([
    [0, "web-1:41"],
    [0.49, "web-1:41"],
    [0.5, "web-2:42"],
    [0.99, "web-2:42"],
  ])("picks any instance by the random number %d", (random, id) => {
    vi.spyOn(Math, "random").mockReturnValue(random);

    expect(pickInstance(instances, null)?.id).toBe(id);
  });

  it("finds the chosen instance and nothing instead of one that is gone", () => {
    expect(pickInstance(instances, "web-2:42")?.id).toBe("web-2:42");
    expect(pickInstance(instances, "web-3:43")).toBeUndefined();
  });

  it("has nothing to pick among no instances", () => {
    expect(pickInstance([], null)).toBeUndefined();
  });
});
