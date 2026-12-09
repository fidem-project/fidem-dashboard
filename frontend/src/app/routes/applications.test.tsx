import { act, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { Application, RoleManifest } from "@/protocol.gen";
import { buildRoleManifest } from "@/testing/build-registry";
import { renderApp } from "@/testing/render-app";

/** `wallets` 1.4.0 with the roles `web` and `worker`, the shape of `examples/webapp` of fidem. */
function buildWallets(overrides: Partial<Record<"web" | "worker", RoleManifest[]>> = {}): Application {
  return {
    name: "wallets",
    versions: [
      {
        version: "1.4.0",
        roles: [
          {
            name: "web",
            manifests: overrides.web ?? [buildRoleManifest("9f2c4e1a7b3d5f60", ["web-1:41", "web-2:57"])],
          },
          { name: "worker", manifests: overrides.worker ?? [buildRoleManifest("4b8d0c2e6a1f3e95", ["worker-1:63"])] },
        ],
      },
    ],
  };
}

/** Renders the app connected to the server, which has sent a snapshot with the applications. */
async function showRegistry(...applications: Application[]) {
  const app = renderApp();
  app.server.acceptConnection();
  await app.server.sendRegistry({ applications });
  return app;
}

describe("Applications", () => {
  describe("before the first snapshot", () => {
    it("shows that it connects", () => {
      renderApp();

      expect(within(screen.getByRole("main")).getByText("Connecting…")).toBeInTheDocument();
      expect(screen.getByRole("status")).toHaveTextContent("Connecting…");
    });
  });

  describe("with a snapshot", () => {
    it("shows the application, its version and the roles with links to their catalogs", async () => {
      await showRegistry(buildWallets());

      const application = screen.getByRole("region", { name: "wallets" });
      expect(within(application).getByRole("heading", { level: 3, name: "Version 1.4.0" })).toBeInTheDocument();
      expect(within(application).getByRole("link", { name: "web" })).toHaveAttribute("href", "/apps/wallets/1.4.0/web");
      expect(within(application).getByRole("link", { name: "worker" })).toBeInTheDocument();
      expect(screen.getByRole("status")).toHaveTextContent("Connected");
    });

    it("shows each instance with how long ago it connected", async () => {
      await showRegistry(buildWallets());

      expect(screen.getByText("2 instances")).toBeInTheDocument();
      expect(screen.getByText("web-1:41").closest("li")).toHaveTextContent("connected 5 minutes ago");
    });

    it("links each instance to its page, in a group of a manifest too", async () => {
      await showRegistry(
        buildWallets({
          web: [
            buildRoleManifest("9f2c4e1a7b3d5f6071e2", ["web-1:41"]),
            buildRoleManifest("0aa17c93e5d24b6f88c1", ["web-3:12"]),
          ],
        }),
      );

      expect(screen.getByRole("link", { name: "web-1:41" })).toHaveAttribute(
        "href",
        "/apps/wallets/1.4.0/web/instances/web-1:41",
      );
      expect(screen.getByRole("link", { name: "web-3:12" })).toHaveAttribute(
        "href",
        "/apps/wallets/1.4.0/web/instances/web-3:12",
      );
    });

    it("collapses the instances of a role when there are more than five", async () => {
      const ids = ["web-1:41", "web-2:57", "web-3:12", "web-4:88", "web-5:23", "web-6:70"];

      const { user } = await showRegistry(buildWallets({ web: [buildRoleManifest("9f2c4e1a7b3d5f60", ids)] }));

      expect(screen.getByText("web-6:70")).not.toBeVisible();
      await user.click(screen.getByText("Show 6 instances"));
      expect(screen.getByText("web-6:70")).toBeVisible();
    });

    it("warns about a role whose instances run different code and groups them by manifest", async () => {
      await showRegistry(
        buildWallets({
          web: [
            buildRoleManifest("9f2c4e1a7b3d5f6071e2", ["web-1:41", "web-2:57"]),
            buildRoleManifest("0aa17c93e5d24b6f88c1", ["web-3:12"]),
          ],
        }),
      );

      expect(screen.getByText("Instances run different code")).toBeInTheDocument();
      expect(screen.getByText("9f2c4e1a7b3d").closest("p")).toHaveTextContent("Manifest 9f2c4e1a7b3d · 2 instances");
      expect(screen.getByText("0aa17c93e5d2").closest("p")).toHaveTextContent("Manifest 0aa17c93e5d2 · 1 instance");
      expect(screen.getByRole("link", { name: "0aa17c93e5d2" })).toHaveAttribute(
        "href",
        "/apps/wallets/1.4.0/web?manifest=0aa17c93e5d24b6f88c1",
      );
      expect(screen.getByText("3 instances")).toBeInTheDocument();
    });

    it("tells how to connect an agent when no application is connected", async () => {
      await showRegistry();

      expect(screen.getByText("No applications connected")).toBeInTheDocument();
    });
  });

  describe("when the connection is lost", () => {
    it("keeps the last snapshot and tells when it came", async () => {
      const { server } = await showRegistry(buildWallets());

      server.dropConnection();

      expect(screen.getByRole("link", { name: "web" })).toBeInTheDocument();
      expect(screen.getByRole("status")).toHaveTextContent(/^Reconnecting… Last update at /);
    });

    it("subscribes again on the next connection", async () => {
      const { server } = await showRegistry(buildWallets());
      server.dropConnection();

      act(() => {
        window.dispatchEvent(new Event("online"));
      });
      // Fails unless the app sends `subscribe` on the new connection.
      server.acceptConnection();

      expect(server.connectionCount).toBe(2);
      expect(screen.getByRole("status")).toHaveTextContent("Connected");
    });
  });

  describe("when the server rejects the subscription", () => {
    it("shows the error of the server", async () => {
      const { server } = renderApp();

      server.rejectSubscription("Invalid params: unknown topic");

      expect(await screen.findByText("Registry unavailable: Invalid params: unknown topic")).toBeInTheDocument();
    });
  });
});
