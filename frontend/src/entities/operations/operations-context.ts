import { createContext, use, useEffect, useSyncExternalStore } from "react";

import type { OperationList } from "@/entities/operations/operation-list";
import { type OperationsStore, UNKNOWN_OPERATION, type WatchedOperation } from "@/entities/operations/operations-store";

/** The store lives as long as the app, so the value of the context never changes and rerenders nothing. */
export const OperationsContext = createContext<OperationsStore | null>(null);

/** Watches the list of operations of the instance while the component is mounted: rerenders on each notification. */
export function useInstanceOperations(instance: string): OperationList | null {
  const store = useOperationsStore();
  useEffect(() => store.watch(instance), [store, instance]);
  return useSyncExternalStore(store.subscribe, () => store.getOperations(instance));
}

/**
 * Watches the operation while the component is mounted: rerenders on each notification and on a failed subscription.
 * Without the connection of the number there is nothing to watch: the number means nothing without it.
 */
export function useOperation(instance: string, connectedAt: string | null, id: number): WatchedOperation {
  const store = useOperationsStore();
  useEffect(
    () => (connectedAt === null ? undefined : store.watchOperation({ instance, connectedAt, id })),
    [store, instance, connectedAt, id],
  );
  return useSyncExternalStore(store.subscribe, () =>
    connectedAt === null ? UNKNOWN_OPERATION : store.getOperation({ instance, connectedAt, id }),
  );
}

function useOperationsStore(): OperationsStore {
  const store = use(OperationsContext);
  if (store === null) {
    throw new Error("The operations must be read within OperationsContext");
  }
  return store;
}
