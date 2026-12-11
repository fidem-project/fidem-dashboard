import type { OperationFeed } from "@/entities/operations/operation-feed";
import type { OperationStep } from "@/protocol.gen";

/** How many divisions the scale has at most, besides the one at 0. */
const MAX_DIVISIONS = 5;
const NICE_MULTIPLIERS = [1, 2, 5, 10] as const;

/**
 * The end of the scale in seconds from the start of the operation: its duration once it finishes. A running operation
 * that is still followed grows by the clock of the browser, `now` in milliseconds, but never ends before the steps the
 * agent reported: the clocks of the agent and of the browser differ. One that is no longer followed, `now` is `null`,
 * stops at the end of its last known step.
 */
export function scaleEnd({ summary, steps }: OperationFeed, now: number | null): number {
  if (summary.duration !== null) {
    return summary.duration;
  }
  const lastKnownEnd = Math.max(0, ...[...steps.values()].map((step) => step.offset + (step.duration ?? 0)));
  return now === null ? lastKnownEnd : Math.max(now / 1000 - summary.started_at, lastKnownEnd);
}

/** Where a step starts and ends on the scale, as fractions of it. A running step reaches the end of the scale. */
export function stepSpan(step: OperationStep, end: number): { start: number; finish: number } {
  const finish = step.duration === null ? end : step.offset + step.duration;
  return { start: fractionOf(step.offset, end), finish: fractionOf(finish, end) };
}

/**
 * The step of the divisions of the scale: the least of 1, 2 and 5 times a power of ten that is at least a fifth of the
 * scale, so the scale has 3 to 6 divisions with the one at 0. `null` for a scale of nothing.
 */
export function divisionStep(end: number): number | null {
  if (end <= 0) {
    return null;
  }
  const least = end / MAX_DIVISIONS;
  const power = 10 ** Math.floor(Math.log10(least));
  const multiplier = NICE_MULTIPLIERS.find((candidate) => candidate * power >= least) ?? 10;
  return multiplier * power;
}

/** The divisions of the scale from 0, in seconds. */
export function divisions(end: number): number[] {
  const step = divisionStep(end);
  if (step === null) {
    return [0];
  }
  // Rounding keeps 3 × 0.1 from falling short of 0.3 and dropping the last division.
  const count = Math.floor(Number((end / step).toPrecision(12)));
  return Array.from({ length: count + 1 }, (_, index) => index * step);
}

/** The place of the moment on the scale, as a fraction of its end: 0 on an empty scale. */
export function fractionOf(seconds: number, end: number): number {
  return end > 0 ? Math.min(1, seconds / end) : 0;
}
