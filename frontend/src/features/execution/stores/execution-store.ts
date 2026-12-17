import type { RoleRef } from "@/config/paths";
import { type ExecutionOutcome, rejectedOutcome } from "@/features/execution/utils/execution-outcome";
import {
  generatedKeys,
  type IdempotencyKeys,
  keyOfMessage,
  keysAfterSend,
  keysAfterSuccess,
  keysWithNewKey,
} from "@/features/execution/utils/idempotency-key";
import type { RpcClient } from "@/lib/rpc-client";
import type { ExecuteParams, ExecuteResult, InstanceExecuteParams } from "@/protocol.gen";

/** A command or a query of a role. */
export interface MessageRef {
  readonly role: RoleRef;
  readonly name: string;
  readonly version: number;
}

/** The connection of an instance an execution runs on, as the registry gives it. */
export interface ExecutionTarget {
  readonly instance: string;
  readonly connectedAt: string;
}

/** What the app keeps of the execution of a message while the tab of the browser is open. */
export interface ExecutionState {
  /** The edited text of the message, `null` while it is the skeleton of the schema. */
  readonly message: string | null;
  /** The ID of the chosen instance, `null` for any. */
  readonly instanceId: string | null;
  readonly keys: IdempotencyKeys;
  /** The last run, `null` before the first one. */
  readonly run: ExecutionRun | null;
}

/** A run of a message on an instance. */
export type ExecutionRun = { readonly target: ExecutionTarget } & (
  | { readonly status: "running"; readonly startedAt: number }
  | { readonly status: "finished"; readonly outcome: ExecutionOutcome }
);

/** The edited texts of the inputs of guards by the name of the input. */
export type EditedInputs = ReadonlyMap<string, string>;

const NO_EDITED_INPUTS: EditedInputs = new Map();

/** What to run, with its JSON parsed. */
export interface ExecutionRequest {
  readonly target: ExecutionTarget;
  /** The text of the message: the idempotency key belongs to it. */
  readonly messageText: string;
  readonly message: ExecuteParams["message"];
  readonly inputs: ExecuteParams["inputs"];
  /** Whether the idempotency key goes with the message: a query writes nothing and needs none. */
  readonly sendsKey: boolean;
}

/**
 * The executions of commands and queries for the whole app: what the user has typed, what runs and how the last run
 * ended. A page that comes back finds them, and an answer comes whether the page is open or not.
 *
 * It lives in memory only: the inputs of guards hold tokens and passwords.
 *
 * The getters and `subscribe` follow the contract of `useSyncExternalStore`: the states are replaced, never mutated.
 */
export class ExecutionStore {
  readonly #rpc: RpcClient;
  readonly #states = new Map<string, ExecutionState>();
  /** The edited inputs by the application: its messages share them. */
  readonly #inputs = new Map<string, EditedInputs>();
  readonly #listeners = new Set<() => void>();

  constructor(rpc: RpcClient) {
    this.#rpc = rpc;
  }

  /** The state of the message. The first call makes it, so its generated keys stay the same for each next one. */
  readonly getState = (ref: MessageRef): ExecutionState => {
    const key = messageKey(ref);
    let state = this.#states.get(key);
    if (state === undefined) {
      state = { message: null, instanceId: null, keys: generatedKeys(), run: null };
      this.#states.set(key, state);
    }
    return state;
  };

  readonly getInputs = (app: string): EditedInputs => this.#inputs.get(app) ?? NO_EDITED_INPUTS;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  editMessage(ref: MessageRef, message: string): void {
    this.#update(ref, () => ({ message }));
  }

  editInput(app: string, name: string, text: string): void {
    this.#inputs.set(app, new Map(this.getInputs(app)).set(name, text));
    this.#notifyListeners();
  }

  chooseInstance(ref: MessageRef, instanceId: string | null): void {
    this.#update(ref, () => ({ instanceId }));
  }

  typeKey(ref: MessageRef, value: string): void {
    this.#update(ref, ({ keys }) => ({ keys: { ...keys, typed: value } }));
  }

  generateKey(ref: MessageRef, messageText: string): void {
    this.#update(ref, ({ keys }) => ({ keys: keysWithNewKey(keys, messageText) }));
  }

  /** Runs the message and resolves once its outcome is in the state. A message runs once at a time. */
  async execute(ref: MessageRef, request: ExecutionRequest): Promise<void> {
    const { target, messageText } = request;
    const { keys, run } = this.getState(ref);
    if (run?.status === "running") {
      throw new Error(`${ref.name} is running already`);
    }
    this.#update(ref, () => ({
      keys: keysAfterSend(keys, messageText),
      run: { target, status: "running", startedAt: Date.now() },
    }));
    const outcome = await this.#request(ref, request, keyOfMessage(keys, messageText));
    this.#update(ref, (state) => ({
      keys: outcome.kind === "succeeded" ? keysAfterSuccess(state.keys, messageText) : state.keys,
      run: { target, status: "finished", outcome },
    }));
  }

  async #request(ref: MessageRef, request: ExecutionRequest, key: string): Promise<ExecutionOutcome> {
    const params: InstanceExecuteParams = {
      instance: request.target.instance,
      connected_at: request.target.connectedAt,
      execute: {
        name: ref.name,
        version: ref.version,
        message: request.message,
        inputs: request.inputs,
        ...(request.sendsKey ? { idempotency_key: key } : {}),
      },
    };
    try {
      // The server answers `execute` with `ExecuteResult`, and it is not validated: see `RpcClient`.
      const result = (await this.#rpc.request("execute", params)) as ExecuteResult;
      return { kind: "succeeded", result };
    } catch (error) {
      return rejectedOutcome(error);
    }
  }

  #update(ref: MessageRef, change: (state: ExecutionState) => Partial<ExecutionState>): void {
    const state = this.getState(ref);
    this.#states.set(messageKey(ref), { ...state, ...change(state) });
    this.#notifyListeners();
  }

  #notifyListeners(): void {
    for (const listener of this.#listeners) {
      listener();
    }
  }
}

function messageKey({ role, name, version }: MessageRef): string {
  return JSON.stringify([role.app, role.version, role.role, name, version]);
}
