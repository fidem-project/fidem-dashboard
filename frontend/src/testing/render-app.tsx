import { act, render } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { createMemoryRouter } from "react-router";

import { createApp } from "@/app/app";
import { routes } from "@/app/router";
import { manifestSearch } from "@/config/paths";
import type { ErrorObject, GetManifestParams, Manifest, Registry } from "@/protocol.gen";
import { registryOfWeb, runs, WEB_PATH } from "@/testing/build-registry";
import { connectClient, type FakeSockets, type SentRequest } from "@/testing/fake-socket";

/** Renders the whole app at the path with a real client over fake sockets, which the returned server drives. */
export function renderApp(path = "/") {
  const { client, sockets } = connectClient();
  const user = userEvent.setup();
  render(createApp(client, createMemoryRouter(routes, { initialEntries: [path] })));
  return { user, server: new FakeServer(sockets) };
}

/**
 * Opens a page of the role `web` by a direct link, with the manifest picked in the address, and loads the manifest:
 * `page` is the path after the role, empty for the catalog.
 */
export async function openRolePage(page: string, hash: string, manifest: Manifest) {
  const app = renderApp(`${WEB_PATH}${page}${manifestSearch(hash)}`);
  app.server.acceptConnection();
  await app.server.sendRegistry(registryOfWeb(runs(hash, 1)));
  await app.server.sendManifest(hash, manifest);
  return app;
}

/** The server side of the fake sockets: opens connections, answers the subscription and the requests of manifests. */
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

  /** Awaits `act`: a page of a role suspends on the manifest of the snapshot. */
  async sendRegistry(registry: Registry): Promise<void> {
    await act(async () => {
      this.#sockets.last.receive({ method: "registry", params: registry });
      await settle();
    });
  }

  dropConnection(): void {
    act(() => {
      this.#sockets.last.drop();
    });
  }

  /** Answers the last request of the manifest with the hash on the current socket. */
  async sendManifest(hash: string, manifest: Manifest): Promise<void> {
    await this.#answerManifestRequest(hash, { result: manifest });
  }

  async failManifestRequest(hash: string, error: ErrorObject): Promise<void> {
    await this.#answerManifestRequest(hash, { error });
  }

  /** The hashes of the manifests the app requested, on every connection in order. */
  get manifestRequests(): string[] {
    return this.#sockets.all.flatMap((socket) =>
      socket.requests.filter((request) => request.method === "get_manifest").map(requestedHash),
    );
  }

  get connectionCount(): number {
    return this.#sockets.all.length;
  }

  /** Awaits `act`: the answer resumes the suspended page. */
  async #answerManifestRequest(hash: string, answer: object): Promise<void> {
    await act(async () => {
      // The app sends the request again on a new connection only once the microtasks of the reconnection run.
      await settle();
      const socket = this.#sockets.last;
      const request = socket.requests.findLast(
        (sent) => sent.method === "get_manifest" && requestedHash(sent) === hash,
      );
      if (request === undefined) {
        throw new Error(`The app requested no manifest ${hash} on the current connection`);
      }
      socket.receive({ id: request.id, ...answer });
      await settle();
    });
  }

  #openAndAnswerSubscription(answer: object): void {
    const socket = this.#sockets.last;
    act(() => {
      socket.open();
      socket.receive({ id: socket.lastRequest("subscribe").id, ...answer });
    });
  }
}

/** The hash of a `get_manifest` request: the app sends it with `GetManifestParams`. */
function requestedHash(request: SentRequest): string {
  return (request.params as GetManifestParams).hash;
}

/**
 * Runs the microtasks queued so far: an answer settles the request, then the result of the cache, then React resumes
 * the suspended page.
 */
async function settle(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}
