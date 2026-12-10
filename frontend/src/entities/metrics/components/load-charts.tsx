import { type ChartSpec, LoadChart } from "@/entities/metrics/components/load-chart";
import {
  BYTES_IN_MIB,
  formatCount,
  formatCpu,
  formatDuration,
  formatLag,
  formatMemory,
  formatPercentile,
  formatRate,
} from "@/entities/metrics/format-load";
import type { TimedLoad, Percentile } from "@/entities/metrics/instance-load";

const tickFormat = new Intl.NumberFormat("en", { maximumFractionDigits: 2 });

/** The load as the figures show it, with a point per snapshot; the legend formats the values as the figures do. */
const CHARTS: readonly ChartSpec[] = [
  {
    title: "Operations per second",
    formatTick: (value) => tickFormat.format(value),
    series: [
      {
        label: "Operations/s",
        color: "--chart-1",
        value: (load) => load.operationsPerSecond,
        format: (load) => formatRate(load.operationsPerSecond),
      },
      {
        label: "Errors/s",
        color: "--destructive",
        value: (load) => load.errorsPerSecond,
        format: (load) => formatRate(load.errorsPerSecond),
      },
    ],
  },
  {
    title: "In flight",
    formatTick: (value) => tickFormat.format(value),
    hasWholeTicks: true,
    series: [
      {
        label: "Operations",
        color: "--chart-1",
        value: (load) => load.inFlight,
        format: (load) => formatCount(load.inFlight),
      },
      {
        label: "Deliveries",
        color: "--chart-2",
        value: (load) => load.deliveriesInFlight,
        format: (load) => formatCount(load.deliveriesInFlight),
      },
    ],
  },
  {
    title: "Duration",
    // The exponents of 2 in ms: the bounds of the buckets double from 1 ms, so a whole tick is a bound.
    formatTick: (exponent) => formatDuration(2 ** exponent / 1000),
    hasWholeTicks: true,
    isStepped: true,
    series: [
      {
        label: "p50",
        color: "--chart-1",
        value: (load) => exponentOf(load.p50),
        format: (load) => formatPercentile(load.p50),
      },
      {
        label: "p95",
        color: "--chart-2",
        value: (load) => exponentOf(load.p95),
        format: (load) => formatPercentile(load.p95),
      },
    ],
  },
  {
    title: "Event loop lag",
    formatTick: (ms) => `${tickFormat.format(ms)} ms`,
    series: [
      {
        label: "Lag",
        color: "--chart-1",
        value: (load) => load.loopLagSeconds * 1000,
        format: (load) => formatLag(load.loopLagSeconds),
      },
    ],
  },
  {
    title: "CPU",
    formatTick: (percent) => `${tickFormat.format(percent)}%`,
    series: [
      {
        label: "CPU",
        color: "--chart-1",
        value: (load) => load.cpuPercent,
        format: (load) => formatCpu(load.cpuPercent),
      },
    ],
  },
  {
    title: "Memory",
    formatTick: (mib) => `${tickFormat.format(mib)} MiB`,
    series: [
      {
        label: "Memory",
        color: "--chart-1",
        value: (load) => (load.memoryBytes === null ? null : load.memoryBytes / BYTES_IN_MIB),
        format: (load) => formatMemory(load.memoryBytes),
      },
    ],
  },
];

/** The charts of the load over the history, two in a row on a wide screen. */
export function LoadCharts({ history }: { history: readonly TimedLoad[] }) {
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {CHARTS.map((spec) => (
        <LoadChart key={spec.title} spec={spec} history={history} />
      ))}
    </div>
  );
}

/** A percentile above the last bound is drawn at the bound: the legend tells them apart. */
function exponentOf(percentile: Percentile | null): number | null {
  return percentile === null ? null : Math.log2(percentile.seconds * 1000);
}
