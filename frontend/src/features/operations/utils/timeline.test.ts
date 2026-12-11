import { describe, expect, it } from "vitest";

import type { OperationFeed } from "@/entities/operations/operation-feed";
import { divisions, divisionStep, scaleEnd, stepSpan } from "@/features/operations/utils/timeline";
import type { OperationStep } from "@/protocol.gen";
import { buildStep, rootStep, runningOperation, STARTED_AT } from "@/testing/build-operations";

const RUNNING = runningOperation(1);

/** A running operation whose last known step ends 30 ms after its start. */
function runningFeed(...steps: OperationStep[]): OperationFeed {
  const all = [rootStep(RUNNING), buildStep(1, { offset: 0.01, duration: 0.02 }), ...steps];
  return { summary: RUNNING, steps: new Map(all.map((step) => [step.index, step])) };
}

/** The clock of the browser the seconds after the start of the operation, in milliseconds. */
function after(seconds: number): number {
  return (STARTED_AT + seconds) * 1000;
}

describe("scaleEnd", () => {
  it("is the duration of a finished operation", () => {
    const summary = { ...RUNNING, status: "succeeded" as const, duration: 0.012 };

    expect(scaleEnd({ summary, steps: new Map() }, after(5))).toBe(0.012);
  });

  it("grows with the clock of the browser while a running operation is followed", () => {
    expect(scaleEnd(runningFeed(), after(2))).toBeCloseTo(2);
  });

  it("does not end before the last known step when the clock of the browser is behind", () => {
    expect(scaleEnd(runningFeed(), after(-1))).toBeCloseTo(0.03);
  });

  it("stops at the end of the last known step once nothing follows the operation", () => {
    expect(scaleEnd(runningFeed(), null)).toBeCloseTo(0.03);
  });
});

describe("stepSpan", () => {
  it("places a step by its start and its end on the scale", () => {
    expect(stepSpan(buildStep(1, { offset: 0.01, duration: 0.02 }), 0.04)).toEqual({ start: 0.25, finish: 0.75 });
  });

  it("stretches a running step to the end of the scale", () => {
    expect(stepSpan(buildStep(1, { offset: 0.01, duration: null }), 0.04)).toEqual({ start: 0.25, finish: 1 });
  });

  it("puts every step at the start of a scale of nothing", () => {
    expect(stepSpan(buildStep(1, { offset: 0, duration: 0 }), 0)).toEqual({ start: 0, finish: 0 });
  });
});

describe("divisions", () => {
  it("step by the least of 1, 2 and 5 times a power of ten that is a fifth of the scale at least", () => {
    expect(divisionStep(0.012)).toBeCloseTo(0.005);
    expect(divisionStep(0.03)).toBeCloseTo(0.01);
    expect(divisionStep(1.24)).toBeCloseTo(0.5);
    expect(divisionStep(0.0004)).toBeCloseTo(0.0001);
  });

  it("go from 0 to the end of the scale, 3 to 6 of them", () => {
    expect(divisions(0.012).map((seconds) => Math.round(seconds * 1000))).toEqual([0, 5, 10]);
    expect(divisions(0.0499)).toHaveLength(5);
    expect(divisions(0.05)).toHaveLength(6);
  });

  it("keep the division at the end of the scale despite rounding", () => {
    expect(divisions(0.3)).toHaveLength(4);
  });

  it("are only 0 on a scale of nothing", () => {
    expect(divisions(0)).toEqual([0]);
  });
});
