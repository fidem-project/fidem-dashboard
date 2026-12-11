import { isFinished, mergeOperation, type OperationFeed } from "@/entities/operations/operation-feed";
import { mergeOperations, type OperationList } from "@/entities/operations/operation-list";
import { ignoringLostConnection, RpcError, type RpcClient } from "@/lib/rpc-client";
import type { InstanceOperation, InstanceOperations, SubscribeParams } from "@/protocol.gen";

const OPERATIONS = "operations";
const OPERATION = "operation";

/** One operation of an instance: its number belongs to one connection of the agent. */
export interface OperationRef {
  readonly instance: string;
  readonly connectedAt: string;
  readonly id: number;
}

/** What the app knows of a watched operation. */
export interface WatchedOperation {
  /** `null` until the first notification. */
  readonly feed: OperationFeed | null;
  /** The error of the last answered `subscribe`, `null` while it has not failed. */
  readonly error: RpcError | null;
}

/** An operation before its first notification and answer. */
export const UNKNOWN_OPERATION: WatchedOperation = { feed: null, error: null };

/** The params of `subscribe` and `unsubscribe` for the list of operations of the instance. */
export function operationsTopic(instance: string): SubscribeParams {
  return { topic: { kind: OPERATIONS, instance } };
}

/** The params of `subscribe` and `unsubscribe` for one operation. */
export function operationTopic({ instance, connectedAt, id }: OperationRef): SubscribeParams {
  return { topic: { kind: OPERATION, instance, connected_at: connectedAt, id } };
}

/**
 * One watch of an operation. A late answer to the `subscribe` of an ended watch must not reach the next watch of the
 * same operation, so an answer finds its watch by identity.
 */
interface OperationWatch {
  readonly ref: OperationRef;
  state: WatchedOperation;
}

/**
 * The lists of operations and the single operations the pages watch, for the whole app: subscribes to each of them on
 * every connection and merges the notifications. The server answers `subscribe` to a list at once and sends its state
 * once the agent sends it, so a list comes by notifications only.
 *
 * One page watches an instance or an operation at a time: the list is on one tab of the instance, the operation on its
 * own page.
 *
 * The getters and `subscribe` follow the contract of `useSyncExternalStore`: the states are replaced, never mutated.
 */
export class OperationsStore {
  readonly #rpc: RpcClient;
  /** The lists of the watched instances, `null` until the first notification. */
  readonly #lists = new Map<string, OperationList | null>();
  /** The watched operations by `operationKey`. */
  readonly #operations = new Map<string, OperationWatch>();
  readonly #listeners = new Set<() => void>();

  constructor(rpc: RpcClient) {
    this.#rpc = rpc;
    rpc.onStatusChange((connection) => {
      if (connection === "connected") {
        this.#subscribeAgain();
      }
    });
    rpc.onNotification(OPERATIONS, (params) => {
      // The server sends `InstanceOperations` in this notification, and it is not validated: see `RpcClient`.
      this.#receiveList(params as InstanceOperations);
    });
    rpc.onNotification(OPERATION, (params) => {
      // The server sends `InstanceOperation` in this notification, and it is not validated: see `RpcClient`.
      this.#receiveOperation(params as InstanceOperation);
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

  /**
   * Subscribes to the operation until the returned function stops watching it and forgets it. Without a connection the
   * next one subscribes, and so does each next one until the operation finishes: its final state does not change, and
   * the agent soon forgets the operation.
   */
  watchOperation(ref: OperationRef): () => void {
    const key = operationKey(ref);
    if (this.#operations.has(key)) {
      throw new Error(`Operation ${key} is watched already: one page watches an operation at a time`);
    }
    const watch: OperationWatch = { ref, state: UNKNOWN_OPERATION };
    this.#operations.set(key, watch);
    void ignoringLostConnection(this.#subscribeOperation(watch));
    return () => {
      this.#operations.delete(key);
      void ignoringLostConnection(this.#rpc.request("unsubscribe", operationTopic(ref)));
    };
  }

  /** The list of the watched instance, `null` until its first notification. */
  readonly getOperations = (instance: string): OperationList | null => this.#lists.get(instance) ?? null;

  /** The watched operation, unknown before its watch starts. */
  readonly getOperation = (ref: OperationRef): WatchedOperation =>
    this.#operations.get(operationKey(ref))?.state ?? UNKNOWN_OPERATION;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  #subscribeAgain(): void {
    for (const instance of this.#lists.keys()) {
      void ignoringLostConnection(this.#rpc.request("subscribe", operationsTopic(instance)));
    }
    for (const watch of this.#operations.values()) {
      const { feed } = watch.state;
      if (feed === null || !isFinished(feed.summary)) {
        void ignoringLostConnection(this.#subscribeOperation(watch));
      }
    }
  }

  /**
   * A failed `subscribe` is kept beside the feed and is not sent again until the next connection. A lost connection
   * rejects with `ConnectionClosedError` and changes nothing: the next connection subscribes again.
   */
  async #subscribeOperation(watch: OperationWatch): Promise<void> {
    let error: RpcError | null = null;
    try {
      await this.#rpc.request("subscribe", operationTopic(watch.ref));
    } catch (failure) {
      if (!(failure instanceof RpcError)) {
        throw failure;
      }
      error = failure;
    }
    if (this.#operations.get(operationKey(watch.ref)) === watch && watch.state.error !== error) {
      watch.state = { ...watch.state, error };
      this.#notifyListeners();
    }
  }

  #receiveList(notification: InstanceOperations): void {
    const { instance } = notification;
    if (this.#lists.has(instance)) {
      this.#lists.set(instance, mergeOperations(this.#lists.get(instance) ?? null, notification));
      this.#notifyListeners();
    }
  }

  #receiveOperation(notification: InstanceOperation): void {
    const { instance, connected_at: connectedAt, operation } = notification;
    const watch = this.#operations.get(operationKey({ instance, connectedAt, id: operation.operation.id }));
    if (watch !== undefined) {
      watch.state = { ...watch.state, feed: mergeOperation(watch.state.feed, notification) };
      this.#notifyListeners();
    }
  }

  #notifyListeners(): void {
    for (const listener of this.#listeners) {
      listener();
    }
  }
}

function operationKey({ instance, connectedAt, id }: OperationRef): string {
  return JSON.stringify([instance, connectedAt, id]);
}
