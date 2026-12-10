import { useEffect, useRef } from "react";
import uPlot from "uplot";

import { NO_VALUE } from "@/entities/metrics/format-load";
import type { InstanceTotals, TimedLoad } from "@/entities/metrics/instance-load";

/** The height of the plot with its axes, the legend goes below. */
const PLOT_HEIGHT = 180;
/** The same in every chart, so the plots of charts with a common cursor line up. */
const VALUE_AXIS_SIZE = 72;
/**
 * The least distance between the ticks of values in px. Under the default 30 px a plot of 180 px with durations up to
 * 512 ms gets ticks only at 1 ms and 32 ms.
 */
const VALUE_TICK_SPACE = 20;
/** The charts of a page move their cursors together. */
const SYNC_KEY = "load";
/** Whole ticks: 1, 2, 5, 10, 20, 50 and so on. */
const WHOLE_INCREMENTS = Array.from({ length: 10 }, (_, power) => [1, 2, 5].map((step) => step * 10 ** power)).flat();
const STEPPED_PATH = uPlot.paths.stepped?.({ align: 1 });
const timeFormat = new Intl.DateTimeFormat(undefined, { timeStyle: "medium" });
/** How far the tooltip keeps from the cursor in px. */
const TOOLTIP_OFFSET = 12;

export interface ChartSeries {
  readonly label: string;
  /** The custom property of the color. */
  readonly color: `--${string}`;
  /** In the unit of the ticks; `null` leaves a gap in the line. */
  readonly value: (load: InstanceTotals) => number | null;
  /** The value in the legend. */
  readonly format: (load: InstanceTotals) => string;
}

export interface ChartSpec {
  readonly title: string;
  readonly series: readonly ChartSeries[];
  readonly formatTick: (value: number) => string;
  /** Ticks only at whole values, as for counts. */
  readonly hasWholeTicks?: boolean;
  /** Steps from point to point instead of slopes, as for values that jump between bounds. */
  readonly isStepped?: boolean;
}

/**
 * A chart of the load over time from 0 up, as wide as its container. Its cursor moves together with the cursors of the
 * other charts, and the tooltip by the cursor of the hovered chart shows the values under it. The legend shows the last
 * values.
 *
 * `spec` is drawn once, so it is a constant of a module.
 */
export function LoadChart({ spec, history }: { spec: ChartSpec; history: readonly TimedLoad[] }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<uPlot | null>(null);
  // The legend formats the loads themselves, not the plotted numbers: a percentile above the last bound is not one.
  const historyRef = useRef(history);

  useEffect(() => {
    const container = containerRef.current;
    if (container === null) {
      throw new Error("The container of a chart mounts with the chart");
    }
    const chart = new uPlot(chartOptions(spec, historyRef, container), chartData(spec, historyRef.current), container);
    chartRef.current = chart;
    const observer = new ResizeObserver(() => {
      chart.setSize({ width: container.clientWidth, height: PLOT_HEIGHT });
    });
    observer.observe(container);
    return () => {
      observer.disconnect();
      chart.destroy();
      chartRef.current = null;
    };
  }, [spec]);

  useEffect(() => {
    historyRef.current = history;
    chartRef.current?.setData(chartData(spec, history));
  }, [spec, history]);

  return (
    <figure className="flex min-w-0 flex-col gap-2">
      <figcaption className="font-medium">{spec.title}</figcaption>
      <div ref={containerRef} role="img" aria-label={spec.title} />
    </figure>
  );
}

function chartData(spec: ChartSpec, history: readonly TimedLoad[]): uPlot.AlignedData {
  return [
    history.map(({ time }) => time),
    ...spec.series.map((series) => history.map(({ load }) => series.value(load))),
  ];
}

/**
 * The colors come from the theme: uPlot reads them on every draw, and every snapshot draws the chart, so it follows a
 * new theme of the system.
 */
function chartOptions(
  spec: ChartSpec,
  historyRef: { readonly current: readonly TimedLoad[] },
  container: HTMLElement,
): uPlot.Options {
  const color = (property: `--${string}`) => () => getComputedStyle(container).getPropertyValue(property).trim();
  const axis: uPlot.Axis = {
    stroke: color("--muted-foreground"),
    font: `12px ${getComputedStyle(container).fontFamily}`,
    grid: { stroke: color("--border"), width: 1 },
    ticks: { stroke: color("--border"), width: 1 },
  };
  const lastPoint = () => historyRef.current.at(-1);
  return {
    width: container.clientWidth,
    height: PLOT_HEIGHT,
    // No zoom: every snapshot would reset it. No hiding a series by its legend either. No horizontal line: the charts
    // with a common cursor would draw it at the same height in other units.
    cursor: { sync: { key: SYNC_KEY }, y: false, drag: { x: false, y: false }, bind: { click: () => null } },
    scales: { y: { range: (_chart, _min, max) => uPlot.rangeNum(0, max > 0 ? max : 1, 0.1, true) } },
    axes: [
      axis,
      {
        ...axis,
        size: VALUE_AXIS_SIZE,
        space: VALUE_TICK_SPACE,
        values: (_chart, ticks) => ticks.map(spec.formatTick),
        ...(spec.hasWholeTicks === true ? { incrs: WHOLE_INCREMENTS } : {}),
      },
    ],
    plugins: [tooltip(spec, (idx) => historyRef.current[idx])],
    // The legend ignores the cursor: the tooltip shows the values under it.
    series: [
      {
        label: "Time",
        value: () => {
          const point = lastPoint();
          return point === undefined ? NO_VALUE : timeFormat.format(point.time * 1000);
        },
      },
      ...spec.series.map((series): uPlot.Series => ({
        label: series.label,
        stroke: color(series.color),
        width: 2,
        ...(spec.isStepped === true ? { paths: STEPPED_PATH } : {}),
        value: () => {
          const point = lastPoint();
          return point === undefined ? NO_VALUE : series.format(point.load);
        },
      })),
    ],
  };
}

/**
 * The time and the values under the cursor, by the cursor of the hovered chart only: the charts with a common cursor
 * get it with no event of the mouse. Screen readers skip it, they read the figures.
 */
function tooltip(spec: ChartSpec, pointAt: (idx: number) => TimedLoad | undefined): uPlot.Plugin {
  const element = document.createElement("div");
  element.className =
    "bg-popover text-popover-foreground pointer-events-none absolute z-10 flex flex-col gap-1 rounded-md border px-3 py-2 text-xs whitespace-nowrap shadow-md";
  element.setAttribute("aria-hidden", "true");
  element.hidden = true;
  return {
    hooks: {
      init: (chart) => {
        chart.over.append(element);
      },
      setCursor: (chart) => {
        const { left = -1, top = -1, idx, event } = chart.cursor;
        const point = idx == null ? undefined : pointAt(idx);
        const isHovered = event?.type === "mousemove" && left >= 0;
        element.hidden = !isHovered || point === undefined;
        if (!element.hidden && point !== undefined) {
          element.replaceChildren(tooltipTime(point), ...spec.series.map((series) => tooltipRow(series, point)));
          placeBy(element, chart.over, left, top);
        }
      },
    },
  };
}

function tooltipTime(point: TimedLoad): HTMLElement {
  const time = document.createElement("div");
  time.className = "text-muted-foreground";
  time.textContent = timeFormat.format(point.time * 1000);
  return time;
}

function tooltipRow(series: ChartSeries, point: TimedLoad): HTMLElement {
  const row = document.createElement("div");
  row.className = "flex items-center gap-2";
  const swatch = document.createElement("span");
  swatch.className = "size-2.5 shrink-0 rounded-full";
  swatch.style.backgroundColor = `var(${series.color})`;
  const label = document.createElement("span");
  label.textContent = series.label;
  const value = document.createElement("span");
  value.className = "ms-auto ps-4 font-medium tabular-nums";
  value.textContent = series.format(point.load);
  row.append(swatch, label, value);
  return row;
}

/** Below and to the right of the cursor, or on the other side where the plot ends. */
function placeBy(element: HTMLElement, plot: HTMLElement, left: number, top: number): void {
  const fitsRight = left + TOOLTIP_OFFSET + element.offsetWidth <= plot.clientWidth;
  const fitsBelow = top + TOOLTIP_OFFSET + element.offsetHeight <= plot.clientHeight;
  element.style.left = `${(fitsRight ? left + TOOLTIP_OFFSET : left - TOOLTIP_OFFSET - element.offsetWidth).toString()}px`;
  element.style.top = `${Math.max(0, fitsBelow ? top + TOOLTIP_OFFSET : top - TOOLTIP_OFFSET - element.offsetHeight).toString()}px`;
}
