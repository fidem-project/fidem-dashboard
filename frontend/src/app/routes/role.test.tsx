import { act, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { MANIFEST_NOT_FOUND } from "@/entities/manifest/manifest-cache";
import type { Registry, RoleManifest } from "@/protocol.gen";
import {
  buildCommand,
  buildDependency,
  buildEffect,
  buildFunction,
  buildGuard,
  buildInput,
  buildManifest,
  buildQuery,
} from "@/testing/build-manifest";
import { buildRoleManifest } from "@/testing/build-registry";
import { renderApp } from "@/testing/render-app";

const WEB_PATH = "/apps/wallets/1.4.0/web";
const CURRENT_HASH = "9f2c4e1a7b3d5f6071e2";
const OTHER_HASH = "0aa17c93e5d24b6f88c1";

const CURRENT_MANIFEST = buildManifest({ commands: [buildCommand("CreateWallet")] });
const OTHER_MANIFEST = buildManifest({ commands: [buildCommand("CloseWallet")] });

/** The manifest of the role with as many instances as given. */
function runs(hash: string, instanceCount: number): RoleManifest {
  const ids = Array.from({ length: instanceCount }, (_, index) => `web-${index.toString()}:${hash.slice(0, 4)}`);
  return buildRoleManifest(hash, ids);
}

/** `wallets` 1.4.0 with the role `web` running the manifests, the snapshot is empty without them. */
function registryOfWeb(...manifests: RoleManifest[]): Registry {
  if (manifests.length === 0) {
    return { applications: [] };
  }
  return {
    applications: [{ name: "wallets", versions: [{ version: "1.4.0", roles: [{ name: "web", manifests }] }] }],
  };
}

/** Opens the page by a direct link with the server connected and the snapshot sent. */
async function openRole(registry: Registry, path = WEB_PATH) {
  const app = renderApp(path);
  app.server.acceptConnection();
  await app.server.sendRegistry(registry);
  return app;
}

/** Opens the catalog of `web`, which runs one manifest, and loads the manifest. */
async function openCatalog(manifest = CURRENT_MANIFEST, path = WEB_PATH) {
  const app = await openRole(registryOfWeb(runs(CURRENT_HASH, 2)), path);
  await app.server.sendManifest(CURRENT_HASH, manifest);
  return app;
}

describe("Role", () => {
  describe("opened by a direct link", () => {
    it("connects, then loads the default manifest and shows its catalog", async () => {
      const { server } = renderApp(WEB_PATH);

      expect(screen.getByRole("heading", { level: 1, name: "web" })).toBeInTheDocument();
      expect(within(screen.getByRole("main")).getByText("Connecting…")).toBeInTheDocument();

      server.acceptConnection();
      await server.sendRegistry(registryOfWeb(runs(CURRENT_HASH, 2)));
      expect(screen.getByText("Loading the manifest…")).toBeInTheDocument();

      await server.sendManifest(CURRENT_HASH, CURRENT_MANIFEST);
      expect(screen.getByRole("link", { name: "CreateWallet" })).toBeInTheDocument();
      expect(screen.queryByText(/not running|anymore/)).not.toBeInTheDocument();
      expect(server.manifestRequests).toEqual([CURRENT_HASH]);
    });
  });

  describe("with several manifests", () => {
    it("shows the one with the most instances and marks it as the default", async () => {
      const { server } = await openRole(registryOfWeb(runs(OTHER_HASH, 3), runs(CURRENT_HASH, 1)));

      await server.sendManifest(OTHER_HASH, OTHER_MANIFEST);

      const manifests = screen.getByRole("navigation", { name: "Manifests" });
      expect(within(manifests).getByRole("link", { current: "page" })).toHaveTextContent(
        "0aa17c93e5d2· 3 instancesdefault",
      );
      expect(screen.getByRole("link", { name: "CloseWallet" })).toBeInTheDocument();
    });

    it("keeps the shown manifest when another one becomes the default", async () => {
      const { server } = await openRole(registryOfWeb(runs(CURRENT_HASH, 2), runs(OTHER_HASH, 1)));
      await server.sendManifest(CURRENT_HASH, CURRENT_MANIFEST);

      await server.sendRegistry(registryOfWeb(runs(OTHER_HASH, 3), runs(CURRENT_HASH, 1)));

      expect(screen.getByRole("link", { name: "CreateWallet" })).toBeInTheDocument();
      expect(server.manifestRequests).toEqual([CURRENT_HASH]);
    });

    it("loads the manifest the user picks and puts it into the address", async () => {
      const { user, server } = await openRole(registryOfWeb(runs(CURRENT_HASH, 2), runs(OTHER_HASH, 1)));
      await server.sendManifest(CURRENT_HASH, CURRENT_MANIFEST);

      const manifests = screen.getByRole("navigation", { name: "Manifests" });
      // The navigation suspends on the new manifest, and React resumes it only after an awaited `act`: user-event
      // wraps each event in a synchronous one.
      await act(async () => {
        await user.click(within(manifests).getByRole("link", { name: /0aa17c93e5d2/ }));
      });
      await server.sendManifest(OTHER_HASH, OTHER_MANIFEST);

      expect(screen.getByRole("link", { name: "CloseWallet" })).toHaveAttribute(
        "href",
        `${WEB_PATH}/commands/CloseWallet?manifest=${OTHER_HASH}`,
      );
      expect(within(manifests).getByRole("link", { current: "page" })).toHaveTextContent("0aa17c93e5d2");
    });
  });

  describe("when the code stops running", () => {
    it("keeps the catalog of a role that is gone and shows it again when the role returns", async () => {
      const { server } = await openCatalog();

      await server.sendRegistry(registryOfWeb());

      expect(screen.getByText(/This role is not running/)).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "CreateWallet" })).toBeInTheDocument();

      await server.sendRegistry(registryOfWeb(runs(CURRENT_HASH, 1)));

      expect(screen.queryByText(/This role is not running/)).not.toBeInTheDocument();
      expect(server.manifestRequests).toEqual([CURRENT_HASH]);
    });

    it("links to the running manifest when the instances run other code", async () => {
      const { server } = await openCatalog();

      await server.sendRegistry(registryOfWeb(runs(OTHER_HASH, 2)));

      expect(screen.getByText(/No instances run this manifest anymore/)).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Open the running manifest 0aa17c93e5d2" })).toHaveAttribute(
        "href",
        `${WEB_PATH}?manifest=${OTHER_HASH}`,
      );
      expect(screen.getByRole("link", { name: "CreateWallet" })).toBeInTheDocument();
    });
  });

  describe("when there is no manifest to show", () => {
    it("tells that the role is not running without asking the server", async () => {
      const { server } = await openRole(registryOfWeb());

      expect(screen.getByText(/This role is not running/)).toBeInTheDocument();
      expect(server.manifestRequests).toEqual([]);
    });

    it("asks the server for the manifest in the address and tells when it has none", async () => {
      const { server } = await openRole(registryOfWeb(), `${WEB_PATH}?manifest=${OTHER_HASH}`);

      await server.failManifestRequest(OTHER_HASH, { code: MANIFEST_NOT_FOUND, message: "Manifest not found" });

      expect(screen.getByText("The server has no manifest 0aa17c93e5d2: no instance runs it.")).toBeInTheDocument();
    });

    it("loads the manifest once a snapshot has its hash again", async () => {
      const { server } = await openRole(registryOfWeb(), `${WEB_PATH}?manifest=${CURRENT_HASH}`);
      await server.failManifestRequest(CURRENT_HASH, { code: MANIFEST_NOT_FOUND, message: "Manifest not found" });

      await server.sendRegistry(registryOfWeb(runs(CURRENT_HASH, 1)));
      await server.sendManifest(CURRENT_HASH, CURRENT_MANIFEST);

      expect(screen.getByRole("link", { name: "CreateWallet" })).toBeInTheDocument();
    });
  });

  describe("when the request of the manifest fails", () => {
    it("asks again on the next connection when the connection is lost", async () => {
      const { server } = await openRole(registryOfWeb(runs(CURRENT_HASH, 2)));

      server.dropConnection();
      act(() => {
        window.dispatchEvent(new Event("online"));
      });
      server.acceptConnection();
      await server.sendManifest(CURRENT_HASH, CURRENT_MANIFEST);

      expect(server.manifestRequests).toEqual([CURRENT_HASH, CURRENT_HASH]);
      expect(screen.getByRole("link", { name: "CreateWallet" })).toBeInTheDocument();
    });

    it("shows the error of the server", async () => {
      const { server } = await openRole(registryOfWeb(runs(CURRENT_HASH, 2)));

      await server.failManifestRequest(CURRENT_HASH, { code: -32603, message: "Internal error" });

      expect(screen.getByText("Manifest unavailable: Internal error")).toBeInTheDocument();
    });
  });
});

describe("Role catalog", () => {
  it("shows only the kinds the role declares, with their counts in the contents", async () => {
    await openCatalog(
      buildManifest({
        commands: [buildCommand("CreateWallet", { kind: "staged" }), buildCommand("Deposit")],
        effects: [buildEffect("SendMail", { category: "Effect" })],
      }),
    );

    const contents = screen.getByRole("navigation", { name: "Contents" });
    expect(
      within(contents)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(["Commands2", "Effects1"]);
    expect(screen.queryByRole("region", { name: "Queries" })).not.toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Commands" })).getByText("staged")).toBeInTheDocument();
  });

  it("links each command, query, event and effect to its page with the summary of its docstring", async () => {
    await openCatalog(
      buildManifest({ queries: [buildQuery("GetBalance", { doc: "The balance of a wallet.\n\nIn cents." })] }),
      `${WEB_PATH}?manifest=${CURRENT_HASH}`,
    );

    const queries = screen.getByRole("region", { name: "Queries" });
    expect(within(queries).getByRole("link", { name: "GetBalance" })).toHaveAttribute(
      "href",
      `${WEB_PATH}/queries/GetBalance?manifest=${CURRENT_HASH}`,
    );
    expect(within(queries).getByText("The balance of a wallet.")).toBeInTheDocument();
  });

  it("puts services apart from other dependencies and marks the built-in ones", async () => {
    await openCatalog(
      buildManifest({
        dependencies: [
          buildDependency("mailer", { lifetime: "service" }),
          buildDependency("pool"),
          buildDependency("clock", { factory: null }),
        ],
      }),
    );

    const services = screen.getByRole("region", { name: "Services" });
    const dependencies = screen.getByRole("region", { name: "Dependencies" });
    expect(within(services).getByText("mailer")).toBeInTheDocument();
    expect(within(dependencies).queryByText("mailer")).not.toBeInTheDocument();
    expect(within(dependencies).getByText("clock").closest("summary")).toHaveTextContent("built-in");
    expect(within(dependencies).getByText("pool").closest("summary")).not.toHaveTextContent("built-in");
  });

  it("opens a guard in place with its function, docstring and the entries its arguments get", async () => {
    const { user } = await openCatalog(
      buildManifest({
        guards: [
          buildGuard("owner", {
            function: buildFunction("wallets.logic.owner", {
              doc: "The owner of the wallet.",
              arguments: [
                { parameter: "token", dependency: "token" },
                { parameter: "message", dependency: "message" },
              ],
            }),
          }),
        ],
        inputs: [buildInput("token")],
      }),
    );

    await user.click(screen.getByText("owner"));

    const guard = within(screen.getByRole("region", { name: "Guards" })).getByRole("group");
    expect(guard).toHaveAttribute("open");
    expect(guard).toHaveTextContent("wallets.logic.owner");
    expect(guard).toHaveTextContent("The owner of the wallet.");
    expect(within(guard).getByRole("link", { name: "token" })).toHaveAttribute("href", `${WEB_PATH}#input-token`);
    expect(within(guard).queryByRole("link", { name: "message" })).not.toBeInTheDocument();
  });

  it("opens the dependency an argument links to", async () => {
    const { user } = await openCatalog(
      buildManifest({
        dependencies: [
          buildDependency("pool"),
          buildDependency("repository", {
            factory: buildFunction("wallets.application.repository", {
              arguments: [{ parameter: "pool", dependency: "pool" }],
            }),
          }),
        ],
      }),
    );

    await user.click(screen.getByText("repository"));
    await user.click(screen.getByRole("link", { name: "pool" }));

    // The anchor is the contract of the catalog: the link and the entry meet by it.
    expect(document.getElementById("dependency-pool")).toHaveAttribute("open");
  });

  it("opens the entry named by the address", async () => {
    await openCatalog(buildManifest({ dependencies: [buildDependency("pool")] }), `${WEB_PATH}#dependency-pool`);

    expect(within(screen.getByRole("region", { name: "Dependencies" })).getByRole("group")).toHaveAttribute("open");
  });

  it("tells when the manifest declares nothing", async () => {
    await openCatalog(buildManifest());

    expect(screen.getByText("The manifest declares nothing.")).toBeInTheDocument();
  });
});
