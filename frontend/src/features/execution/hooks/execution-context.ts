import { createContext, use, useSyncExternalStore } from "react";

import type {
  EditedInputs,
  ExecutionState,
  ExecutionStore,
  MessageRef,
} from "@/features/execution/stores/execution-store";

/** The store lives as long as the app, so the value of the context never changes and rerenders nothing. */
export const ExecutionContext = createContext<ExecutionStore | null>(null);

export function useExecutionStore(): ExecutionStore {
  const store = use(ExecutionContext);
  if (store === null) {
    throw new Error("The executions must be read within ExecutionContext");
  }
  return store;
}

/** The execution of the message, rerenders on each change of it. */
export function useExecution(ref: MessageRef): ExecutionState {
  const store = useExecutionStore();
  return useSyncExternalStore(store.subscribe, () => store.getState(ref));
}

/** The inputs the user has edited in the application, rerenders on each edit. */
export function useEditedInputs(app: string): EditedInputs {
  const store = useExecutionStore();
  return useSyncExternalStore(store.subscribe, () => store.getInputs(app));
}
