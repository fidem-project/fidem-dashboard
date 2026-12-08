import { ConnectionClosedError, RpcError, type RpcClient } from "@/lib/rpc-client";
import type { GetManifestParams, Manifest } from "@/protocol.gen";

const GET_MANIFEST = "get_manifest";
/** The error of `get_manifest` for a hash no instance has: `MANIFEST_NOT_FOUND` of the server. */
export const MANIFEST_NOT_FOUND = -32001;

/** The outcome of `get_manifest`: a page shows each of them, so none of them is thrown. */
export type ManifestResult =
  | { readonly kind: "loaded"; readonly manifest: Manifest }
  | { readonly kind: "not-found" }
  | { readonly kind: "failed"; readonly message: string };

/**
 * The manifests of the server by hash for the whole app, read with `use`: one request per hash.
 *
 * A manifest never changes for its hash, so a loaded one stays for the life of the app. A request lost with the
 * connection is sent again on the next one. A failed one stays until `forgetFailures` gets its hash.
 *
 * `subscribe` and `get` follow the contract of `useSyncExternalStore`: `get` returns the same promise until the cache
 * forgets it.
 */
export class ManifestCache {
  readonly #rpc: RpcClient;
  readonly #results = new Map<string, Promise<ManifestResult>>();
  readonly #failedHashes = new Set<string>();
  readonly #listeners = new Set<() => void>();

  constructor(rpc: RpcClient) {
    this.#rpc = rpc;
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  /** The result of `get_manifest` for the hash, requested on the first call. */
  get(hash: string): Promise<ManifestResult> {
    let result = this.#results.get(hash);
    if (result === undefined) {
      result = this.#load(hash);
      this.#results.set(hash, result);
    }
    return result;
  }

  /**
   * Forgets the failed requests of the running hashes, so the next `get` asks again: only a hash some instance runs
   * can succeed. Reads nothing while no request has failed.
   */
  forgetFailures(runningHashes: Iterable<string>): void {
    if (this.#failedHashes.size === 0) {
      return;
    }
    let isChanged = false;
    for (const hash of runningHashes) {
      if (this.#failedHashes.delete(hash)) {
        this.#results.delete(hash);
        isChanged = true;
      }
    }
    if (isChanged) {
      for (const listener of this.#listeners) {
        listener();
      }
    }
  }

  async #load(hash: string): Promise<ManifestResult> {
    const params = { hash } satisfies GetManifestParams;
    for (;;) {
      try {
        // The server answers `get_manifest` with `Manifest`, and it is not validated: see `RpcClient`.
        const manifest = (await this.#rpc.request(GET_MANIFEST, params)) as Manifest;
        return { kind: "loaded", manifest };
      } catch (error) {
        if (error instanceof RpcError) {
          this.#failedHashes.add(hash);
          return error.code === MANIFEST_NOT_FOUND ? { kind: "not-found" } : { kind: "failed", message: error.message };
        }
        if (!(error instanceof ConnectionClosedError)) {
          throw error;
        }
        await this.#rpc.connected();
      }
    }
  }
}
