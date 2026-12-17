import { onTestFinished } from "vitest";

import { parseExactJson } from "@/lib/exact-json";
import { RpcClient, type Socket } from "@/lib/rpc-client";

export interface SentRequest {
  id: number;
  method: string;
  params: unknown;
}

/** A socket the test drives in place of the server: opens, answers, sends notifications and drops. */
export class FakeSocket implements Socket {
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  readonly requests: SentRequest[] = [];
  isClosed = false;

  send(data: string): void {
    // The client sends only requests, and this fake is their only reader.
    this.requests.push(parseExactJson(data) as SentRequest);
  }

  close(): void {
    this.isClosed = true;
  }

  open(): void {
    this.onopen?.(new Event("open"));
  }

  receive(message: object): void {
    this.onmessage?.(new MessageEvent("message", { data: JSON.stringify({ jsonrpc: "2.0", ...message }) }));
  }

  drop(): void {
    this.onclose?.(new CloseEvent("close", { code: 1006 }));
  }

  /** The last request of the method, and with these params if given: they are compared as JSON. */
  lastRequest(method: string, params?: object): SentRequest {
    const request = this.requests.findLast(
      (sent) =>
        sent.method === method && (params === undefined || JSON.stringify(sent.params) === JSON.stringify(params)),
    );
    if (request === undefined) {
      throw new Error(`The client sent no ${method} request ${JSON.stringify(params ?? {})} on this socket`);
    }
    return request;
  }
}

/** Creates the sockets of the client and keeps them in order: each reconnection adds one. */
export class FakeSockets {
  readonly all: FakeSocket[] = [];

  readonly create = (): FakeSocket => {
    const socket = new FakeSocket();
    this.all.push(socket);
    return socket;
  };

  get last(): FakeSocket {
    const socket = this.all.at(-1);
    if (socket === undefined) {
      throw new Error("The client created no socket");
    }
    return socket;
  }
}

/**
 * A connected client over fake sockets, closed when the test finishes. Without jitter by default: `random` returns
 * the middle of its range.
 */
export function connectClient({ random = () => 0.5 }: { random?: () => number } = {}) {
  const sockets = new FakeSockets();
  const client = new RpcClient({ url: "ws://dashboard.test/api", createSocket: sockets.create, random });
  client.connect();
  onTestFinished(() => {
    client.close();
  });
  return { client, sockets };
}
