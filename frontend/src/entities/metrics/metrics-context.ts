import { createContext, use, useEffect, useSyncExternalStore } from "react";

import type { MetricsSeries } from "@/entities/metrics/metrics-series";
import type { MetricsStore } from "@/entities/metrics/metrics-store";

/** The store lives as long as the app, so the value of the context never changes and rerenders nothing. */
export const MetricsContext = createContext<MetricsStore | null>(null);

/** Watches the metrics of the instance while the component is mounted: rerenders on each snapshot. */
export function useInstanceMetrics(instance: string): MetricsSeries {
  const store = use(MetricsContext);
  if (store === null) {
    throw new Error("useInstanceMetrics must be used within MetricsContext");
  }
  useEffect(() => store.watch(instance), [store, instance]);
  return useSyncExternalStore(store.subscribe, () => store.getSeries(instance));
}
