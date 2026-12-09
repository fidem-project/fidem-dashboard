import type { Percentile } from "@/entities/metrics/instance-load";

/** Shown in place of a figure there is nothing to count from. */
export const NO_VALUE = "—";

export const BYTES_IN_MIB = 2 ** 20;

const countFormat = new Intl.NumberFormat("en", { maximumFractionDigits: 0 });
const oneDecimalFormat = new Intl.NumberFormat("en", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
/** The bounds of the buckets from a second up: 1.024 s, 32.768 s, 60 s. */
const secondsFormat = new Intl.NumberFormat("en", { maximumFractionDigits: 3 });

/** Operations or errors per second. */
export function formatRate(perSecond: number | null): string {
  return perSecond === null ? NO_VALUE : oneDecimalFormat.format(perSecond);
}

export function formatCount(count: number): string {
  return countFormat.format(count);
}

/** The bound of the bucket of the percentile: "≤ 8 ms", or "> 60 s" past the last bound. */
export function formatPercentile(percentile: Percentile | null): string {
  if (percentile === null) {
    return NO_VALUE;
  }
  const sign = percentile.kind === "at-most" ? "≤" : ">";
  return `${sign} ${formatDuration(percentile.seconds)}`;
}

export function formatLag(seconds: number): string {
  return `${countFormat.format(seconds * 1000)} ms`;
}

export function formatCpu(percent: number | null): string {
  return percent === null ? NO_VALUE : `${countFormat.format(percent)}%`;
}

/** `null` where the agent cannot read the memory of its process. */
export function formatMemory(bytes: number | null): string {
  return bytes === null ? NO_VALUE : `${oneDecimalFormat.format(bytes / BYTES_IN_MIB)} MiB`;
}

/** A duration of an operation: "8 ms", "1.024 s". */
export function formatDuration(seconds: number): string {
  return seconds < 1 ? `${countFormat.format(seconds * 1000)} ms` : `${secondsFormat.format(seconds)} s`;
}
