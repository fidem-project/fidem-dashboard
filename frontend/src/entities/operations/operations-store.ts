import { mergeOperations, type OperationList } from "@/entities/operations/operation-list";
import { ignoringLostConnection, type RpcClient } from "@/lib/rpc-client";
import type { InstanceOperations, SubscribeParams } from "@/protocol.gen";

const OPERATIONS = "operations";

/** The params of `subscribe` and `unsubscribe` for the list of operations of the instance. */
export function operationsTopic(instance: string): SubscribeParams {
  return { topic: { kind: OPERATIONS, instance } };
}

/**
 * The lists of operations of the watched instances for the whole app: subscribes to each of them on every connection
 * and merges the notifications into the list. The server answers `subscribe` at once and sends the state of the list
 * once the agent sends it, so the list comes by notifications only.
 *
 * One page watches an instance at a time: the list is on one tab of the instance.
 *
 * `subscribe` and `getOperations` follow the contract of `useSyncExternalStore`: the lists are replaced, never mutated.
 */
export class OperationsStore {
  readonly #rpc: RpcClient;
  /** The lists of the watched instances, `null` until the first notification. */
  readonly #lists = new Map<string, OperationList | null>();
  readonly #listeners = new Set<() => void>();

  constructor(rpc: RpcClient) {
    this.#rpc = rpc;
    rpc.onStatusChange((connection) => {
      if (connection === "connected") {
        for (const instance of this.#lists.keys()) {
          void ignoringLostConnection(this.#rpc.request("subscribe", operationsTopic(instance)));
        }
      }
    });
    rpc.onNotification(OPERATIONS, (params) => {
      // The server sends `InstanceOperations` in this notification, and it is not validated: see `RpcClient`.
      const notification = params as InstanceOperations;
      const { instance } = notification;
      if (this.#lists.has(instance)) {
        this.#lists.set(instance, mergeOperations(this.#lists.get(instance) ?? null, notification));
        for (const listener of this.#listeners) {
          listener();
        }
      }
    });
  }

  /**
   * Subscribes to the list of the instance until the returned function stops watching it and forgets the list. Without
   * a connection the next one subscribes.
   */
  watch(instance: string): () => void {
    if (this.#lists.has(instance)) {
      throw new Error(`The operations of ${instance} are watched already: one page watches an instance at a time`);
    }
    this.#lists.set(instance, null);
    void ignoringLostConnection(this.#rpc.request("subscribe", operationsTopic(instance)));
    return () => {
      this.#lists.delete(instance);
      void ignoringLostConnection(this.#rpc.request("unsubscribe", operationsTopic(instance)));
    };
  }

  /** The list of the watched instance, `null` until its first notification. */
  readonly getOperations = (instance: string): OperationList | null => this.#lists.get(instance) ?? null;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };
}
