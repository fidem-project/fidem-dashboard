const relativeTime = new Intl.RelativeTimeFormat("en", { numeric: "always" });

/** The smallest unit of `formatAge`: a page that shows ages updates them this often. */
export const AGE_UNIT_MS = 60_000;

const UNITS = [
  ["day", 86_400_000],
  ["hour", 3_600_000],
  ["minute", AGE_UNIT_MS],
] as const satisfies readonly (readonly [Intl.RelativeTimeFormatUnit, number])[];

/** How long ago the instance connected, in the largest whole unit: "3 hours ago". */
export function formatAge(connectedAt: number, now: number): string {
  const elapsed = now - connectedAt;
  for (const [unit, unitMs] of UNITS) {
    if (elapsed >= unitMs) {
      return relativeTime.format(-Math.floor(elapsed / unitMs), unit);
    }
  }
  // Also a moment ahead of `now`: the clock of the browser may lag behind the server.
  return "just now";
}

export function formatInstanceCount(count: number): string {
  return count === 1 ? "1 instance" : `${count.toString()} instances`;
}
