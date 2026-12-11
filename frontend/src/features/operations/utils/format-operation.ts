const timeFormat = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  fractionalSecondDigits: 3,
  hourCycle: "h23",
});
const millisecondsFormat = new Intl.NumberFormat("en", { maximumFractionDigits: 0, useGrouping: false });
const fractionOfMillisecondFormat = new Intl.NumberFormat("en", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const secondsFormat = new Intl.NumberFormat("en", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** The start of an operation, Unix seconds of the agent, as a date. */
export function startDate(startedAt: number): Date {
  return new Date(startedAt * 1000);
}

/** The time of day in the time zone of the browser, to the millisecond: "14:03:21.123". */
export function formatStartTime(date: Date): string {
  return timeFormat.format(date);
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
