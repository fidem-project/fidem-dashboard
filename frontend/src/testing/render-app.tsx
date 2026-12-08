import { act, render } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { createMemoryRouter } from "react-router";

import { createApp } from "@/app/app";
import { routes } from "@/app/router";
import type { Registry } from "@/protocol.gen";
import { connectClient, type FakeSockets } from "@/testing/fake-socket";

/** Renders the whole app at the path with a real client over fake sockets, which the returned server drives. */
export function renderApp(path = "/") {
  const { client, sockets } = connectClient();
  const user = userEvent.setup();
  render(createApp(client, createMemoryRouter(routes, { initialEntries: [path] })));
  return { user, server: new FakeServer(sockets) };
}

/** The server side of the fake sockets: opens connections and answers the subscription to the registry. */
class FakeServer {
  readonly #sockets: FakeSockets;

  constructor(sockets: FakeSockets) {
    this.#sockets = sockets;
  }

  /** Opens the current socket and accepts the subscription the app sends on it. */
  acceptConnection(): void {
    this.#openAndAnswerSubscription({ result: null });
  }

  /** Opens the current socket and fails the subscription the app sends on it. */
  rejectSubscription(message: string): void {
    this.#openAndAnswerSubscription({ error: { code: -32602, message } });
  }

  sendRegistry(registry: Registry): void {
    act(() => {
      this.#sockets.last.receive({ method: "registry", params: registry });
    });
  }

  dropConnection(): void {
    act(() => {
      this.#sockets.last.drop();
    });
  }

  get connectionCount(): number {
    return this.#sockets.all.length;
  }

  #openAndAnswerSubscription(answer: object): void {
    const socket = this.#sockets.last;
    act(() => {
      socket.open();
      socket.receive({ id: socket.lastRequest("subscribe").id, ...answer });
    });
  }
}
