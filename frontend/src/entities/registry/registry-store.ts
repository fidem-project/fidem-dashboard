import { ConnectionClosedError, RpcError, type ConnectionStatus, type RpcClient } from "@/lib/rpc-client";
import type { Registry, SubscribeParams } from "@/protocol.gen";

const SUBSCRIBE = "subscribe";
const REGISTRY = "registry";
/** The params of `subscribe` for the registry. */
export const REGISTRY_TOPIC = { topic: { kind: REGISTRY } } satisfies SubscribeParams;

export interface RegistrySnapshot {
  readonly registry: Registry;
  readonly receivedAt: Date;
}

export interface RegistryState {
  readonly connection: ConnectionStatus;
  /** The latest snapshot: it stays while the connection is lost, so a short break does not empty the page. */
  readonly snapshot: RegistrySnapshot | null;
  /** The error of the server on `subscribe`: the store does not ask again until the next connection. */
  readonly subscribeError: string | null;
}

/**
 * The registry of the server for the whole app: subscribes to it on every connection and keeps the latest snapshot.
 *
 * `subscribe` and `getState` follow the contract of `useSyncExternalStore`: the state is replaced, never mutated.
 */
export class RegistryStore {
  readonly #rpc: RpcClient;
  #state: RegistryState;
  readonly #listeners = new Set<() => void>();

  constructor(rpc: RpcClient) {
    this.#rpc = rpc;
    this.#state = { connection: rpc.status, snapshot: null, subscribeError: null };
    rpc.onStatusChange((connection) => {
      this.#update({ connection, subscribeError: null });
      if (connection === "connected") {
        void this.#subscribe();
      }
    });
    rpc.onNotification(REGISTRY, (registry) => {
      // The server sends `Registry` in this notification, and it is not validated: see `RpcClient`.
      this.#update({ snapshot: { registry: registry as Registry, receivedAt: new Date() } });
    });
  }

  readonly getState = (): RegistryState => this.#state;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  async #subscribe(): Promise<void> {
    try {
      await this.#rpc.request(SUBSCRIBE, REGISTRY_TOPIC);
    } catch (error) {
      // A lost connection is not an error of the subscription: the next connection subscribes again.
      if (error instanceof RpcError) {
        this.#update({ subscribeError: error.message });
      } else if (!(error instanceof ConnectionClosedError)) {
        throw error;
      }
    }
  }

  #update(change: Partial<RegistryState>): void {
    this.#state = { ...this.#state, ...change };
    for (const listener of this.#listeners) {
      listener();
    }
  }
}
