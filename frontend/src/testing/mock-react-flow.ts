/**
 * What React Flow needs from a browser and jsdom lacks, after the documentation of React Flow: it measures the nodes
 * through `ResizeObserver` and the offset sizes, and reads the zoom from `DOMMatrixReadOnly`. Every node measures 1 by 1,
 * so the graph lays out, and the tests do not check the positions. The setup of the tests calls it for all of them:
 * jsdom lays nothing out, so no other test reads the sizes.
 */
export function mockReactFlow(): void {
  globalThis.ResizeObserver = ImmediateResizeObserver;
  // @ts-expect-error jsdom has no DOMMatrixReadOnly, React Flow reads only `m22` of it.
  globalThis.DOMMatrixReadOnly = ScaleMatrix;
  Object.defineProperties(HTMLElement.prototype, {
    offsetHeight: { get: offsetSize("height") },
    offsetWidth: { get: offsetSize("width") },
  });
}

class ImmediateResizeObserver implements ResizeObserver {
  readonly #callback: ResizeObserverCallback;

  constructor(callback: ResizeObserverCallback) {
    this.#callback = callback;
  }

  observe(target: Element): void {
    // A browser reports after the layout, when React Flow knows its viewport. React Flow reads only the target of an
    // entry and measures it by itself.
    queueMicrotask(() => {
      this.#callback([{ target } as ResizeObserverEntry], this);
    });
  }

  unobserve(): void {
    // The observer reports once, on observe, so it has nothing to stop.
  }

  disconnect(): void {
    // The observer reports once, on observe, so it has nothing to stop.
  }
}

class ScaleMatrix {
  readonly m22: number;

  constructor(transform?: string) {
    const scale = transform?.match(/scale\(([\d.]+)\)/)?.[1];
    this.m22 = scale === undefined ? 1 : Number(scale);
  }
}

function offsetSize(dimension: "height" | "width") {
  return function (this: HTMLElement): number {
    return Number.parseFloat(this.style[dimension]) || 1;
  };
}
