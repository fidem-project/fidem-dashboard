import { parseExactJson } from "@/lib/exact-json";
import type { ErrorObject } from "@/protocol.gen";

/**
 * `connecting` until the first connection opens, `reconnecting` after it is lost: the frontend tells "not yet" from
 * "no longer".
 */
export type ConnectionStatus = "connecting" | "connected" | "reconnecting";

/** The part of `WebSocket` the client uses, so tests pass a fake socket. */
export interface Socket {
  onopen: ((event: Event) => void) | null;
  onmessage: ((event: MessageEvent) => void) | null;
  onclose: ((event: CloseEvent) => void) | null;
  send(data: string): void;
  close(): void;
}

export interface RpcClientOptions {
  url: string;
  createSocket?: (url: string) => Socket;
  /** The source of the jitter of the reconnection delay, tests fix it. */
  random?: () => number;
}

/** The server answered the request with a JSON-RPC error. */
export class RpcError extends Error {
  readonly code: number;
  /** What the error carries besides its text, as its code defines. */
  readonly data: unknown;

  constructor({ code, message, data }: ErrorObject) {
    super(message);
    this.name = "RpcError";
    this.code = code;
    this.data = data;
  }
}

/** The connection closed before the answer came, or was not open when the request was made. */
export class ConnectionClosedError extends Error {
  constructor() {
    super("The connection to the server is closed");
    this.name = "ConnectionClosedError";
  }
}

/** The connection was not open when the request was made, so the server has not got it. */
export class RequestNotSentError extends ConnectionClosedError {
  constructor() {
    super();
    this.name = "RequestNotSentError";
  }
}

/**
 * Awaits a request whose owner sends it again on the next connection: a lost connection is not an error then, and the
 * server drops the subscriptions of the lost one.
 */
export async function ignoringLostConnection(request: Promise<unknown>): Promise<void> {
  try {
    await request;
  } catch (error) {
    if (!(error instanceof ConnectionClosedError)) {
      throw error;
    }
  }
}

const FIRST_DELAY_MS = 500;
const MAX_DELAY_MS = 10_000;
const JITTER = 0.2;

type Listener<T> = (value: T) => void;

interface PendingRequest {
  resolve: (result: unknown) => void;
  reject: (error: Error) => void;
}

/** The messages of the server; it comes from the same build as the frontend, so they are not validated. */
type ServerMessage =
  | { jsonrpc: "2.0"; id: number; result: unknown }
  | { jsonrpc: "2.0"; id: number; error: ErrorObject }
  | { jsonrpc: "2.0"; method: string; params: unknown };

/**
 * A JSON-RPC 2.0 client over a WebSocket that reconnects by itself.
 *
 * After a lost connection it waits from 0.5 s, doubling up to 10 s with ±20 % jitter, and the delay resets once a
 * connection opens. The `online` event of the browser reconnects at once. The client does not restore subscriptions:
 * their owners subscribe again when the status becomes `connected`.
 */
export class RpcClient {
  readonly #url: string;
  readonly #createSocket: (url: string) => Socket;
  readonly #random: () => number;
  #socket: Socket | null = null;
  #status: ConnectionStatus = "connecting";
  #failedAttempts = 0;
  #reconnectTimer: ReturnType<typeof setTimeout> | undefined;
  #nextId = 1;
  readonly #pending = new Map<number, PendingRequest>();
  readonly #notificationListeners = new Map<string, Set<Listener<unknown>>>();
  readonly #statusListeners = new Set<Listener<ConnectionStatus>>();

  constructor({ url, createSocket = (socketUrl) => new WebSocket(socketUrl), random = Math.random }: RpcClientOptions) {
    this.#url = url;
    this.#createSocket = createSocket;
    this.#random = random;
  }

  get status(): ConnectionStatus {
    return this.#status;
  }

  /** Opens the connection and keeps it open until `close`. */
  connect(): void {
    window.addEventListener("online", this.#reconnectNow);
    this.#open();
  }

  /** Closes the connection and stops reconnecting. */
  close(): void {
    window.removeEventListener("online", this.#reconnectNow);
    clearTimeout(this.#reconnectTimer);
    this.#detachSocket()?.close();
    this.#rejectPending();
  }

  /**
   * Resolves with the result of the request, rejects with `RpcError` or `ConnectionClosedError`, which is
   * `RequestNotSentError` when the request has not left.
   */
  async request(method: string, params: unknown): Promise<unknown> {
    const socket = this.#openSocket();
    if (socket === null) {
      throw new RequestNotSentError();
    }
    const id = this.#nextId++;
    return await new Promise<unknown>((resolve, reject) => {
      this.#pending.set(id, { resolve, reject });
      socket.send(JSON.stringify({ jsonrpc: "2.0", id, method, params }));
    });
  }

  /** Resolves once the connection is open: at once if it is open now, never after `close`. */
  async connected(): Promise<void> {
    if (this.#openSocket() !== null) {
      return;
    }
    await new Promise<void>((resolve) => {
      const listener = (status: ConnectionStatus) => {
        if (status === "connected") {
          this.#statusListeners.delete(listener);
          resolve();
        }
      };
      this.#statusListeners.add(listener);
    });
  }

  /** Calls the listener with the params of each notification of the method. */
  onNotification(method: string, listener: Listener<unknown>): void {
    let listeners = this.#notificationListeners.get(method);
    if (listeners === undefined) {
      listeners = new Set();
      this.#notificationListeners.set(method, listeners);
    }
    listeners.add(listener);
  }

  /** Calls the listener on each change of `status`. */
  onStatusChange(listener: Listener<ConnectionStatus>): void {
    this.#statusListeners.add(listener);
  }

  #open(): void {
    const socket = this.#createSocket(this.#url);
    socket.onopen = () => {
      this.#failedAttempts = 0;
      this.#setStatus("connected");
    };
    socket.onmessage = (event) => {
      // The socket sends text frames only: the server encodes every message as JSON text.
      this.#receive(parseExactJson(event.data as string) as ServerMessage);
    };
    socket.onclose = () => {
      this.#detachSocket();
      this.#rejectPending();
      this.#setStatus(this.#status === "connecting" ? "connecting" : "reconnecting");
      this.#reconnectTimer = setTimeout(() => {
        this.#open();
      }, this.#nextDelay());
    };
    this.#socket = socket;
  }

  readonly #reconnectNow = (): void => {
    if (this.#socket !== null) {
      return;
    }
    clearTimeout(this.#reconnectTimer);
    this.#open();
  };

  #nextDelay(): number {
    const delay = Math.min(FIRST_DELAY_MS * 2 ** this.#failedAttempts, MAX_DELAY_MS);
    this.#failedAttempts++;
    return delay * (1 + JITTER * (2 * this.#random() - 1));
  }

  #receive(message: ServerMessage): void {
    if ("method" in message) {
      for (const listener of this.#notificationListeners.get(message.method) ?? []) {
        listener(message.params);
      }
      return;
    }
    const pending = this.#pending.get(message.id);
    this.#pending.delete(message.id);
    if ("error" in message) {
      pending?.reject(new RpcError(message.error));
    } else {
      pending?.resolve(message.result);
    }
  }

  /** The socket of the open connection: `close` forgets the socket and keeps the status. */
  #openSocket(): Socket | null {
    return this.#status === "connected" ? this.#socket : null;
  }

  /** Forgets the socket and its handlers, so its late events change nothing. */
  #detachSocket(): Socket | null {
    const socket = this.#socket;
    if (socket !== null) {
      socket.onopen = null;
      socket.onmessage = null;
      socket.onclose = null;
    }
    this.#socket = null;
    return socket;
  }

  #rejectPending(): void {
    for (const { reject } of this.#pending.values()) {
      reject(new ConnectionClosedError());
    }
    this.#pending.clear();
  }

  #setStatus(status: ConnectionStatus): void {
    if (status === this.#status) {
      return;
    }
    this.#status = status;
    for (const listener of this.#statusListeners) {
      listener(status);
    }
  }
}
