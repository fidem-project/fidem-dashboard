import { createContext, use, useEffect, useSyncExternalStore } from "react";

import type { WatchedMetrics } from "@/entities/metrics/load-history";
import type { MetricsStore, WatchOptions } from "@/entities/metrics/metrics-store";

/** The store lives as long as the app, so the value of the context never changes and rerenders nothing. */
export const MetricsContext = createContext<MetricsStore | null>(null);

export function useMetricsStore(): MetricsStore {
  const store = use(MetricsContext);
  if (store === null) {
    throw new Error("useMetricsStore must be used within MetricsContext");
  }
  return store;
}

/** Watches the metrics of the instance while the component is mounted, without rerendering it on a snapshot. */
export function useWatchedInstance(instance: string, { window }: WatchOptions): void {
  const store = useMetricsStore();
  useEffect(() => store.watch(instance, { window }), [store, instance, window]);
}

/** Watches the metrics of the instance while the component is mounted: rerenders on each snapshot. */
export function useInstanceMetrics(instance: string, { window }: WatchOptions): WatchedMetrics {
  const store = useMetricsStore();
  useWatchedInstance(instance, { window });
  return useSyncExternalStore(store.subscribe, () => store.getMetrics(instance));
}
