import { LOAD_PERIOD_SECONDS } from "@/entities/metrics/instance-load";
import {
  appendSnapshot,
  type MetricsSeries,
  replaceWithWindow,
  SERIES_SECONDS,
} from "@/entities/metrics/metrics-series";
import { ConnectionClosedError, RpcError, type RpcClient } from "@/lib/rpc-client";
import type { GetMetricsParams, InstanceMetrics, SubscribeParams } from "@/protocol.gen";

const METRICS = "metrics";
/** The error of `get_metrics` for an instance the registry does not have: `INSTANCE_NOT_FOUND` of the server. */
export const INSTANCE_NOT_FOUND = -32002;

const EMPTY_SERIES: MetricsSeries = [];

/** The params of `subscribe` and `unsubscribe` for the metrics of the instance. */
export function metricsTopic(instance: string): SubscribeParams {
  return { topic: { kind: METRICS, instance } };
}

/** How the page watches an instance: with the window it gets the series of the window, without it only the figures. */
export interface WatchOptions {
  readonly window: boolean;
}

/** A watched instance. Each `watch` makes a new one, so the answers of an earlier watch are told apart. */
interface Watch {
  readonly window: boolean;
  series: MetricsSeries;
  /**
   * The notifications since the window was requested, `null` once it came or the watch stopped. Each load makes a new
   * array, so a load knows whether its window is still awaited.
   */
  pending: InstanceMetrics[] | null;
}

/**
 * The metrics of the watched instances for the whole app: subscribes to each of them on every connection, and for a
 * watch with the window requests the window too, then merges it and the notifications into the series.
 *
 * A series with the window keeps the 15 minutes of the window. One without it keeps only the 10 seconds of the figures:
 * a page with the figures of a hundred instances would otherwise hold hundreds of megabytes.
 *
 * One page watches an instance at a time: two pages with the metrics of one instance are never open together.
 *
 * `subscribe` and `getSeries` follow the contract of `useSyncExternalStore`: a series is replaced, never mutated.
 */
export class MetricsStore {
  readonly #rpc: RpcClient;
  readonly #watches = new Map<string, Watch>();
  readonly #listeners = new Set<() => void>();

  constructor(rpc: RpcClient) {
    this.#rpc = rpc;
    rpc.onStatusChange((connection) => {
      if (connection === "connected") {
        for (const [instance, watch] of this.#watches) {
          void ignoringLostConnection(this.#load(instance, watch));
        }
      }
    });
    rpc.onNotification(METRICS, (params) => {
      // The server sends `InstanceMetrics` in this notification, and it is not validated: see `RpcClient`.
      const snapshot = params as InstanceMetrics;
      const watch = this.#watches.get(snapshot.instance);
      if (watch !== undefined) {
        watch.pending?.push(snapshot);
        this.#update(watch, appendSnapshot(watch.series, snapshot, seriesSeconds(watch)));
      }
    });
  }

  /**
   * Subscribes to the metrics of the instance until the returned function stops watching it. Without a connection the
   * next one subscribes.
   */
  watch(instance: string, { window }: WatchOptions): () => void {
    if (this.#watches.has(instance)) {
      throw new Error(`The metrics of ${instance} are watched already: one page watches an instance at a time`);
    }
    const watch: Watch = { window, series: EMPTY_SERIES, pending: null };
    this.#watches.set(instance, watch);
    void ignoringLostConnection(this.#load(instance, watch));
    return () => {
      watch.pending = null;
      this.#watches.delete(instance);
      void ignoringLostConnection(this.#rpc.request("unsubscribe", metricsTopic(instance)));
    };
  }

  /** The full states of the watched instance from the oldest, empty until a snapshot comes. */
  readonly getSeries = (instance: string): MetricsSeries => this.#watches.get(instance)?.series ?? EMPTY_SERIES;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  /**
   * Subscribes first, so no snapshot falls between the window and the notifications. Without the window the
   * subscription alone fills the series: it sends the current state first.
   */
  async #load(instance: string, watch: Watch): Promise<void> {
    const pending: InstanceMetrics[] | null = watch.window ? [] : null;
    watch.pending = pending;
    await this.#rpc.request("subscribe", metricsTopic(instance));
    if (pending === null) {
      return;
    }
    const window = await this.#requestWindow(instance);
    // The watch stopped meanwhile, or another connection loads it again.
    if (watch.pending === pending) {
      watch.pending = null;
      this.#update(watch, replaceWithWindow(watch.series, window, pending));
    }
  }

  /** An instance the registry does not have yet has no window: its snapshots come once it connects. */
  async #requestWindow(instance: string): Promise<readonly InstanceMetrics[]> {
    try {
      // The server answers `get_metrics` with `Sequence[InstanceMetrics]`, and it is not validated: see `RpcClient`.
      return (await this.#rpc.request("get_metrics", { instance } satisfies GetMetricsParams)) as InstanceMetrics[];
    } catch (error) {
      if (error instanceof RpcError && error.code === INSTANCE_NOT_FOUND) {
        return [];
      }
      throw error;
    }
  }

  #update(watch: Watch, series: MetricsSeries): void {
    if (series === watch.series) {
      return;
    }
    watch.series = series;
    for (const listener of this.#listeners) {
      listener();
    }
  }
}

function seriesSeconds(watch: Watch): number {
  return watch.window ? SERIES_SECONDS : LOAD_PERIOD_SECONDS;
}

/** A lost connection is not an error: the next connection loads again, and the server drops its subscriptions. */
async function ignoringLostConnection(work: Promise<unknown>): Promise<void> {
  try {
    await work;
  } catch (error) {
    if (!(error instanceof ConnectionClosedError)) {
      throw error;
    }
  }
}
