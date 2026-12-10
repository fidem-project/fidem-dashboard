import { createContext, use, useEffect, useSyncExternalStore } from "react";

import type { WatchedMetrics } from "@/entities/metrics/load-history";
import type { MetricsStore, WatchOptions } from "@/entities/metrics/metrics-store";

/** The store lives as long as the app, so the value of the context never changes and rerenders nothing. */
export const MetricsContext = createContext<MetricsStore | null>(null);

/** Watches the metrics of the instance while the component is mounted: rerenders on each snapshot. */
export function useInstanceMetrics(instance: string, { window }: WatchOptions): WatchedMetrics {
  const store = use(MetricsContext);
  if (store === null) {
    throw new Error("useInstanceMetrics must be used within MetricsContext");
  }
  useEffect(() => store.watch(instance, { window }), [store, instance, window]);
  return useSyncExternalStore(store.subscribe, () => store.getMetrics(instance));
}
