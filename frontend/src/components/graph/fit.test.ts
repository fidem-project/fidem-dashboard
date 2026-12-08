import { describe, expect, it } from "vitest";

import { FIT_PADDING, fitGraph, MIN_ZOOM } from "@/components/graph/fit";

describe("fitGraph", () => {
  it("keeps a graph that fits at its size and makes the canvas as high as the graph", () => {
    const fit = fitGraph({ width: 400, height: 200 }, 1000, 700);

    expect(fit).toEqual({ height: 200 + 2 * FIT_PADDING, viewport: { x: 300, y: FIT_PADDING, zoom: 1 } });
  });

  it("zooms a wide graph out to the width of the canvas and lowers the canvas with it", () => {
    const fit = fitGraph({ width: 1904, height: 200 }, 1000, 700);

    expect(fit.viewport.zoom).toBe(0.5);
    expect(fit.height).toBe(100 + 2 * FIT_PADDING);
  });

  it("zooms a tall graph out to the highest canvas", () => {
    const fit = fitGraph({ width: 400, height: 1304 }, 1000, 700);

    expect(fit).toEqual({ height: 700, viewport: { x: 400, y: 24, zoom: 0.5 } });
  });

  it("does not zoom out further than React Flow lets the reader", () => {
    expect(fitGraph({ width: 10_000, height: 200 }, 1000, 700).viewport.zoom).toBe(MIN_ZOOM);
  });

  it("keeps the lowest canvas for a small graph and centers the graph in it", () => {
    const fit = fitGraph({ width: 100, height: 40 }, 1000, 700);

    expect(fit).toEqual({ height: 128, viewport: { x: 450, y: 44, zoom: 1 } });
  });
});
