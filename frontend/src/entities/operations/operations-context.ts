import { createContext, use, useEffect, useSyncExternalStore } from "react";

import type { OperationList } from "@/entities/operations/operation-list";
import type { OperationsStore } from "@/entities/operations/operations-store";

/** The store lives as long as the app, so the value of the context never changes and rerenders nothing. */
export const OperationsContext = createContext<OperationsStore | null>(null);

/** Watches the list of operations of the instance while the component is mounted: rerenders on each notification. */
export function useInstanceOperations(instance: string): OperationList | null {
  const store = use(OperationsContext);
  if (store === null) {
    throw new Error("useInstanceOperations must be used within OperationsContext");
  }
  useEffect(() => store.watch(instance), [store, instance]);
  return useSyncExternalStore(store.subscribe, () => store.getOperations(instance));
}
