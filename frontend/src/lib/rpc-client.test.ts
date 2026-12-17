import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ConnectionClosedError, RequestNotSentError, RpcError, type ConnectionStatus } from "@/lib/rpc-client";
import { connectClient, type FakeSockets } from "@/testing/fake-socket";

/** Drops the current socket and waits for the reconnection after `delayMs`. */
function failAttempt(sockets: FakeSockets, delayMs: number): void {
  sockets.last.drop();
  vi.advanceTimersByTime(delayMs);
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.runOnlyPendingTimers();
  vi.useRealTimers();
});

describe("RpcClient", () => {
  describe("when connected", () => {
    it("resolves each request with the result of its id", async () => {
      const { client, sockets } = connectClient();
      sockets.last.open();

      const first = client.request("get_manifest", { hash: "a" });
      const second = client.request("get_manifest", { hash: "b" });
      const [firstSent, secondSent] = sockets.last.requests;
      sockets.last.receive({ id: secondSent?.id, result: "manifest b" });
      sockets.last.receive({ id: firstSent?.id, result: "manifest a" });

      await expect(first).resolves.toBe("manifest a");
      await expect(second).resolves.toBe("manifest b");
    });

    it("rejects a request answered with an error with RpcError", async () => {
      const { client, sockets } = connectClient();
      sockets.last.open();

      const request = client.request("get_manifest", { hash: "unknown" });
      const sent = sockets.last.lastRequest("get_manifest");
      sockets.last.receive({
        id: sent.id,
        error: { code: -32001, message: "Manifest not found", data: { hash: "a" } },
      });

      await expect(request).rejects.toBeInstanceOf(RpcError);
      await expect(request).rejects.toMatchObject({ code: -32001, data: { hash: "a" } });
    });

    it("keeps a large integer of the result exact", async () => {
      const { client, sockets } = connectClient();
      sockets.last.open();

      const request = client.request("execute", {});
      sockets.last.receive({
        id: sockets.last.lastRequest("execute").id,
        result: { order: JSON.rawJSON("1234567890123456789") },
      });

      expect(JSON.stringify(await request)).toBe('{"order":1234567890123456789}');
    });

    it("passes the params of a notification to the listeners of its method only", () => {
      const { client, sockets } = connectClient();
      const onRegistry = vi.fn<(params: unknown) => void>();
      const onMetrics = vi.fn<(params: unknown) => void>();
      client.onNotification("registry", onRegistry);
      client.onNotification("metrics", onMetrics);
      sockets.last.open();

      sockets.last.receive({ method: "registry", params: { applications: [] } });

      expect(onRegistry).toHaveBeenCalledExactlyOnceWith({ applications: [] });
      expect(onMetrics).not.toHaveBeenCalled();
    });
  });

  describe("when the connection is lost", () => {
    it("rejects the pending requests with ConnectionClosedError", async () => {
      const { client, sockets } = connectClient();
      sockets.last.open();
      const request = client.request("subscribe", { topic: { kind: "registry" } });

      sockets.last.drop();

      await expect(request).rejects.toBeInstanceOf(ConnectionClosedError);
      await expect(request).rejects.not.toBeInstanceOf(RequestNotSentError);
    });

    it("rejects a request made before the next connection opens as not sent", async () => {
      const { client, sockets } = connectClient();
      sockets.last.open();
      sockets.last.drop();

      await expect(client.request("subscribe", {})).rejects.toBeInstanceOf(RequestNotSentError);
    });

    it("waits for the next connection in connected, and resolves it at once while connected", async () => {
      const { client, sockets } = connectClient();
      sockets.last.open();
      await expect(client.connected()).resolves.toBeUndefined();

      sockets.last.drop();
      const connected = client.connected();
      failAttempt(sockets, 500);
      await expect(Promise.race([connected, Promise.resolve("pending")])).resolves.toBe("pending");

      sockets.last.open();
      await expect(connected).resolves.toBeUndefined();
    });

    it("reports reconnecting after a lost connection and connecting before the first one", () => {
      const { client, sockets } = connectClient();
      const statuses: ConnectionStatus[] = [];
      client.onStatusChange((status) => statuses.push(status));

      sockets.last.drop();
      vi.advanceTimersByTime(500);
      sockets.last.open();
      sockets.last.drop();

      expect(statuses).toEqual(["connected", "reconnecting"]);
    });

    it("reconnects after a delay that doubles from 0.5 s with each failed attempt", () => {
      const { sockets } = connectClient();
      sockets.last.open();
      sockets.last.drop();

      vi.advanceTimersByTime(499);
      expect(sockets.all).toHaveLength(1);
      vi.advanceTimersByTime(1);
      expect(sockets.all).toHaveLength(2);

      sockets.last.drop();
      vi.advanceTimersByTime(999);
      expect(sockets.all).toHaveLength(2);
      vi.advanceTimersByTime(1);
      expect(sockets.all).toHaveLength(3);
    });

    it("waits no longer than 10 s between attempts", () => {
      const { sockets } = connectClient();
      failAttempt(sockets, 500);
      failAttempt(sockets, 1000);
      failAttempt(sockets, 2000);
      failAttempt(sockets, 4000);
      failAttempt(sockets, 8000);

      // The sixth attempt would wait 16 s.
      failAttempt(sockets, 10_000);

      expect(sockets.all).toHaveLength(7);
    });

    it("starts again from 0.5 s once a connection opens", () => {
      const { sockets } = connectClient();
      failAttempt(sockets, 500);
      failAttempt(sockets, 1000);

      sockets.last.open();
      sockets.last.drop();
      vi.advanceTimersByTime(500);

      expect(sockets.all).toHaveLength(4);
    });

    it("spreads the delay by up to 20 %", () => {
      const { sockets } = connectClient({ random: () => 0 });
      sockets.last.drop();

      vi.advanceTimersByTime(400);

      expect(sockets.all).toHaveLength(2);
    });

    it("reconnects at once when the browser goes online", () => {
      const { sockets } = connectClient();
      sockets.last.open();
      sockets.last.drop();

      window.dispatchEvent(new Event("online"));

      expect(sockets.all).toHaveLength(2);
    });
  });

  describe("when closed", () => {
    it("closes the socket and does not reconnect", () => {
      const { client, sockets } = connectClient();
      sockets.last.open();

      client.close();
      vi.advanceTimersByTime(60_000);
      window.dispatchEvent(new Event("online"));

      expect(sockets.last.isClosed).toBe(true);
      expect(sockets.all).toHaveLength(1);
    });

    it("rejects the pending requests and never resolves connected", async () => {
      const { client, sockets } = connectClient();
      sockets.last.open();
      const request = client.request("get_manifest", { hash: "9f2c4e1a7b3d" });

      client.close();

      await expect(request).rejects.toBeInstanceOf(ConnectionClosedError);
      // A request retried on the next connection would otherwise retry at once, forever.
      await expect(Promise.race([client.connected(), Promise.resolve("pending")])).resolves.toBe("pending");
    });
  });
});
