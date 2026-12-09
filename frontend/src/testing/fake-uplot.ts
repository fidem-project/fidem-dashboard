import type uPlot from "uplot";

/** The chart drawn into each container: jsdom has no canvas, so the tests read what a chart was given to draw. */
const charts = new WeakMap<HTMLElement, FakeUplot>();

/**
 * Stands for uPlot in the tests: keeps the options and the last data, draws nothing. The setup of the tests mocks the
 * module with it for all of them.
 */
export default class FakeUplot {
  static readonly paths = {};

  readonly options: uPlot.Options;
  data: uPlot.AlignedData;
  readonly #target: HTMLElement;

  constructor(options: uPlot.Options, data: uPlot.AlignedData, target: HTMLElement) {
    this.options = options;
    this.data = data;
    this.#target = target;
    charts.set(target, this);
  }

  setData(data: uPlot.AlignedData): void {
    this.data = data;
  }

  setSize(): void {
    // Nothing is drawn, so nothing is resized.
  }

  destroy(): void {
    charts.delete(this.#target);
  }
}

/** The series of the chart in the container by their labels, the times first under "Time". */
export function plottedSeries(container: HTMLElement): Record<string, readonly unknown[]> {
  const chart = chartIn(container);
  return Object.fromEntries(
    chart.options.series.map((series, index) => [labelOf(series), [...(chart.data[index] ?? [])]]),
  );
}

/** The values of the legend of the chart in the container without a cursor: the last ones. */
export function legendValues(container: HTMLElement): Record<string, unknown> {
  const chart = chartIn(container);
  return Object.fromEntries(
    chart.options.series.map((series, index) => {
      const { value } = series;
      // The fake stands for the uPlot the formatters receive: they read only the index.
      return [labelOf(series), typeof value === "function" ? value(chart as unknown as uPlot, 0, index, null) : value];
    }),
  );
}

function chartIn(container: HTMLElement): FakeUplot {
  const chart = charts.get(container);
  if (chart === undefined) {
    throw new Error("No chart is drawn into the container");
  }
  return chart;
}

function labelOf({ label }: uPlot.Series): string {
  if (typeof label !== "string") {
    throw new Error("The charts name each series with text");
  }
  return label;
}
