import { act, render } from "@testing-library/react";
import { type UserEvent, userEvent } from "@testing-library/user-event";
import { createMemoryRouter } from "react-router";

import { createApp } from "@/app/app";
import { routes } from "@/app/router";
import { manifestSearch } from "@/config/paths";
import { metricsTopic } from "@/entities/metrics/metrics-store";
import { type OperationRef, operationsTopic, operationTopic } from "@/entities/operations/operations-store";
import { REGISTRY_TOPIC } from "@/entities/registry/registry-store";
import type {
  ErrorObject,
  ExecuteResult,
  GetManifestParams,
  InstanceExecuteParams,
  InstanceMetrics,
  InstanceOperation,
  InstanceOperations,
  Manifest,
  Registry,
  SubscribeParams,
} from "@/protocol.gen";
import { registryOfWeb, runs, WEB_PATH } from "@/testing/build-registry";
import { INSTANCE_NOT_FOUND } from "@/lib/rpc-errors";
import { connectClient, type FakeSockets } from "@/testing/fake-socket";

/** Renders the whole app at the path with a real client over fake sockets, which the returned server drives. */
export function renderApp(path = "/") {
  const { client, sockets } = connectClient();
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(createApp(client, router));
  return { user: withAwaitedClicks(userEvent.setup()), server: new FakeServer(sockets), router };
}

/**
 * user-event dispatches each event in a sync `act`, and React does not resume a navigation that suspends there: the
 * page of a role whose manifest is still loading would never open. A click in an awaited `act` lets it resume.
 */
function withAwaitedClicks(user: UserEvent): UserEvent {
  return {
    ...user,
    click: async (element) => {
      await act(async () => {
        await user.click(element);
      });
    },
  };
}

/**
 * Opens a page of the role `web` by a direct link, with the manifest picked in the address, and loads the manifest:
 * `page` is the path after the role, empty for the catalog.
 */
export async function openRolePage(
  page: string,
  hash: string,
  manifest: Manifest,
  registry = registryOfWeb(runs(hash, 1)),
) {
  const app = renderApp(`${WEB_PATH}${page}${manifestSearch(hash)}`);
  app.server.acceptConnection();
  await app.server.sendRegistry(registry);
  await app.server.sendManifest(hash, manifest);
  return app;
}

/**
 * The server side of the fake sockets: opens connections, answers the subscriptions and the requests of manifests and
 * metrics, sends notifications.
 */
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
    await this.#notify("registry", registry);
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

  /**
   * Answers the subscription to the metrics of the instance on the current socket, then its request of the window:
   * with the window, or with `INSTANCE_NOT_FOUND`.
   */
  async acceptMetrics(instance: string, window: readonly InstanceMetrics[] | "not-found"): Promise<void> {
    await this.acceptMetricsSubscription(instance);
    const answer =
      window === "not-found"
        ? { error: { code: INSTANCE_NOT_FOUND, message: "Instance not found" } }
        : { result: window };
    await this.#answer("get_metrics", answer, { instance });
  }

  /** Answers the subscription to the metrics of the instance on the current socket. */
  async acceptMetricsSubscription(instance: string): Promise<void> {
    await this.#acceptSubscription(metricsTopic(instance));
  }

  /** Awaits `act`: the page of an instance suspends on the manifest of the instance once it has a load to show. */
  async sendMetrics(snapshot: InstanceMetrics): Promise<void> {
    await this.#notify("metrics", snapshot);
  }

  /** Answers the subscription to the operations of the instance on the current socket. */
  async acceptOperationsSubscription(instance: string): Promise<void> {
    await this.#acceptSubscription(operationsTopic(instance));
  }

  /** Awaits `act`: the tab of the operations suspends on the manifest of the instance once it has a list to show. */
  async sendOperations(notification: InstanceOperations): Promise<void> {
    await this.#notify("operations", notification);
  }

  /** Answers the subscription to the operation on the current socket. */
  async acceptOperationSubscription(ref: OperationRef): Promise<void> {
    await this.#acceptSubscription(operationTopic(ref));
  }

  /** Fails the subscription to the operation on the current socket. */
  async failOperationSubscription(ref: OperationRef, error: ErrorObject): Promise<void> {
    await this.#answerSubscription(operationTopic(ref), { error });
  }

  /** Sends a notification of one operation. */
  async sendOperation(notification: InstanceOperation): Promise<void> {
    await this.#notify("operation", notification);
  }

  /** Answers the last `execute` on the current socket, with an error or a result. */
  async answerExecute(answer: { result: ExecuteResult } | { error: ErrorObject }): Promise<void> {
    await this.#answer("execute", answer);
  }

  /** The params of each `execute` the app has sent, in order. */
  get executions(): InstanceExecuteParams[] {
    // The app sends `execute` with `InstanceExecuteParams`.
    return this.paramsOf("execute") as InstanceExecuteParams[];
  }

  /**
   * How many subscriptions to the operation the current socket holds: its `subscribe` requests less its `unsubscribe`
   * ones, so the extra mount of Strict Mode does not count and a repeated `subscribe` does.
   */
  operationSubscriptionCount(ref: OperationRef): number {
    const params = JSON.stringify(operationTopic(ref));
    let count = 0;
    for (const request of this.#sockets.last.requests) {
      if (JSON.stringify(request.params) === params) {
        count += request.method === "subscribe" ? 1 : -1;
      }
    }
    return count;
  }

  /** The params of the requests of the method, on every connection in order. */
  paramsOf(method: string): unknown[] {
    return this.#sockets.all.flatMap((socket) =>
      socket.requests.filter((request) => request.method === method).map((request) => request.params),
    );
  }

  /**
   * The instances whose metrics the app is subscribed to on the current socket, by ID: its requests replayed in order.
   * A test reads the state, not the requests, so the extra mount of Strict Mode does not count.
   */
  get metricsSubscriptions(): string[] {
    return this.#instanceSubscriptions("metrics");
  }

  /** The instances whose operations the app is subscribed to on the current socket, as `metricsSubscriptions`. */
  get operationsSubscriptions(): string[] {
    return this.#instanceSubscriptions("operations");
  }

  /** The hashes of the manifests the app requested, on every connection in order. */
  get manifestRequests(): string[] {
    // The app sends `get_manifest` with `GetManifestParams`.
    return this.paramsOf("get_manifest").map((params) => (params as GetManifestParams).hash);
  }

  get connectionCount(): number {
    return this.#sockets.all.length;
  }

  async #answerManifestRequest(hash: string, answer: object): Promise<void> {
    await this.#answer("get_manifest", answer, { hash } satisfies GetManifestParams);
  }

  /** Answers the subscription to the topic on the current socket, once the app has sent it. */
  async #acceptSubscription(params: SubscribeParams): Promise<void> {
    await this.#answerSubscription(params, { result: null });
  }

  async #answerSubscription(params: SubscribeParams, answer: object): Promise<void> {
    await this.#answer("subscribe", answer, params);
  }

  /**
   * Answers the last request of the method, with these params if given, on the current socket. Awaits `act`: the answer
   * may resume a suspended page.
   */
  async #answer(method: string, answer: object, params?: object): Promise<void> {
    await act(async () => {
      // The app sends a request again on a new connection only once the microtasks of the reconnection run.
      await settle();
      const socket = this.#sockets.last;
      socket.receive({ id: socket.lastRequest(method, params).id, ...answer });
      await settle();
    });
  }

  async #notify(method: string, params: unknown): Promise<void> {
    await act(async () => {
      this.#sockets.last.receive({ method, params });
      await settle();
    });
  }

  #instanceSubscriptions(kind: "metrics" | "operations"): string[] {
    const instances = new Set<string>();
    for (const { method, params } of this.#sockets.last.requests) {
      if (method !== "subscribe" && method !== "unsubscribe") {
        continue;
      }
      // The app sends `subscribe` and `unsubscribe` with `SubscribeParams`.
      const { topic } = params as SubscribeParams;
      if (topic.kind === kind && "instance" in topic) {
        if (method === "subscribe") {
          instances.add(topic.instance);
        } else {
          instances.delete(topic.instance);
        }
      }
    }
    return [...instances].sort();
  }

  #openAndAnswerSubscription(answer: object): void {
    const socket = this.#sockets.last;
    act(() => {
      socket.open();
      socket.receive({ id: socket.lastRequest("subscribe", REGISTRY_TOPIC).id, ...answer });
    });
  }
}

/**
 * Runs the microtasks queued so far: an answer settles the request, then the result of the cache, then React resumes
 * the suspended page.
 */
async function settle(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}
