import { createContext, use, useSyncExternalStore } from "react";

import type { RegistryState, RegistryStore } from "@/entities/registry/registry-store";

/** The store lives as long as the app, so the value of the context never changes and rerenders nothing. */
export const RegistryContext = createContext<RegistryStore | null>(null);

/** The registry and the state of the connection to the server, rerenders on each change. */
export function useRegistry(): RegistryState {
  const store = use(RegistryContext);
  if (store === null) {
    throw new Error("useRegistry must be used within RegistryContext");
  }
  return useSyncExternalStore(store.subscribe, store.getState);
}
