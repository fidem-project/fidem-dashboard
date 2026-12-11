const timeFormat = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  fractionalSecondDigits: 3,
  hourCycle: "h23",
});
const dateTimeFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  fractionalSecondDigits: 3,
  hourCycle: "h23",
});
const millisecondsFormat = new Intl.NumberFormat("en", { maximumFractionDigits: 0, useGrouping: false });
const fractionOfMillisecondFormat = new Intl.NumberFormat("en", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const secondsFormat = new Intl.NumberFormat("en", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const divisionFormat = new Intl.NumberFormat("en", { maximumSignificantDigits: 6, useGrouping: false });

/** The start of an operation, Unix seconds of the agent, as a date. */
export function startDate(startedAt: number): Date {
  return new Date(startedAt * 1000);
}

/** The time of day in the time zone of the browser, to the millisecond: "14:03:21.123". */
export function formatStartTime(date: Date): string {
  return timeFormat.format(date);
}

/** The date and the time of day in the time zone of the browser, to the millisecond: "11 Dec 2026, 14:03:21.123". */
export function formatStartDateTime(date: Date): string {
  return dateTimeFormat.format(date);
}

/** A duration of an operation: "0.4 ms", "12 ms", "1.24 s". */
export function formatOperationDuration(seconds: number): string {
  const milliseconds = seconds * 1000;
  if (milliseconds < 1) {
    return `${fractionOfMillisecondFormat.format(milliseconds)} ms`;
  }
  if (seconds < 1) {
    return `${millisecondsFormat.format(milliseconds)} ms`;
  }
  return `${secondsFormat.format(seconds)} s`;
}

/** A division of the scale of the steps, as short as it is round: "0", "0.2 ms", "50 ms", "1.5 s". */
export function formatDivision(seconds: number): string {
  if (seconds === 0) {
    return "0";
  }
  return seconds < 1 ? `${divisionFormat.format(seconds * 1000)} ms` : `${divisionFormat.format(seconds)} s`;
}

/** The recorded steps and the dropped ones past the limit of the agent: "5", "1000 +12 dropped". */
export function formatStepCount(steps: number, droppedSteps: number): string {
  return droppedSteps > 0 ? `${steps.toString()} +${droppedSteps.toString()} dropped` : steps.toString();
}

/** The kind of a step as the feed shows it: "message middleware". */
export function formatStepKind(kind: string): string {
  return kind.replaceAll("_", " ");
}
