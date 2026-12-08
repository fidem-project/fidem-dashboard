import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { manifestSearch } from "@/config/paths";
import type { Manifest } from "@/protocol.gen";
import {
  buildCommand,
  buildDependency,
  buildEffect,
  buildEvent,
  buildEventHandler,
  buildFunction,
  buildGuard,
  buildInput,
  buildManifest,
  buildQuery,
} from "@/testing/build-manifest";
import { registryOfWeb, runs, WEB_PATH } from "@/testing/build-registry";
import { renderApp } from "@/testing/render-app";

const HASH = "9f2c4e1a7b3d5f6071e2";
const MANIFEST_QUERY = manifestSearch(HASH);

/** Opens the page of the role by a direct link, with the manifest picked in the address, and loads the manifest. */
async function openPage(page: string, manifest: Manifest) {
  const app = renderApp(`${WEB_PATH}${page}${MANIFEST_QUERY}`);
  app.server.acceptConnection();
  await app.server.sendRegistry(registryOfWeb(runs(HASH, 1)));
  await app.server.sendManifest(HASH, manifest);
  return app;
}

/** The value of a term of the facts of the page. */
function fact(term: string): HTMLElement {
  const value = screen.getByText(term, { selector: "dt" }).nextElementSibling;
  if (!(value instanceof HTMLElement)) {
    throw new Error(`The term ${term} has no value`);
  }
  return value;
}

function catalogHref(anchor: string): string {
  return `${WEB_PATH}${MANIFEST_QUERY}#${anchor}`;
}

const TRANSFER = buildCommand("transfer", {
  doc: "Moves money between two wallets.",
  type: "wallets.domain.Transfer",
  version: 2,
  kind: "staged",
  schema: { type: "object", title: "Transfer" },
  result: "wallets.domain.Receipt",
  result_schema: null,
  result_schema_error: "Receipt is not serializable",
  handler: buildFunction("wallets.logic.transfer", {
    doc: "Debits the sender first.",
    arguments: [
      { parameter: "sender", dependency: "current_user" },
      { parameter: "command", dependency: "message" },
    ],
  }),
  middlewares: ["audit", "transfer.retry"],
  guards: ["current_session", "current_user"],
  inputs: ["access_token"],
  events: ["transfer_made"],
});

const WALLETS = buildManifest({
  commands: [TRANSFER],
  message_middlewares: [
    { name: "audit", function: buildFunction("wallets.audit", { doc: "Logs the message.\n\nWith its id." }) },
    { name: "transfer.retry", function: buildFunction("wallets.retry") },
  ],
  guards: [
    buildGuard("current_session", { type: "wallets.Session" }),
    buildGuard("current_user", { type: "wallets.User" }),
  ],
  inputs: [buildInput("access_token")],
  events: [
    buildEvent("transfer_made", {
      doc: "A transfer has completed.",
      schema: { title: "TransferMade" },
      handlers: [
        buildEventHandler("notify_recipient", {
          kind: "staged",
          handler: buildFunction("wallets.logic.notify_recipient", { doc: "Emails the recipient." }),
          middlewares: ["audit"],
          events: ["recipient_notified"],
        }),
        buildEventHandler("record_activity"),
      ],
    }),
    buildEvent("recipient_notified", { schema: null, schema_error: "No serializer for RecipientNotified" }),
  ],
});

describe("Command", () => {
  it("shows its docstring, facts and the schemas of its message and result", async () => {
    await openPage("/commands/transfer", WALLETS);

    expect(screen.getByRole("heading", { level: 2, name: "Command transfer" })).toBeInTheDocument();
    expect(screen.getByText("Moves money between two wallets.")).toBeInTheDocument();
    expect(fact("Version")).toHaveTextContent("2");
    expect(fact("Execution")).toHaveTextContent("staged");

    const message = screen.getByRole("region", { name: "Message" });
    expect(within(message).getByText(/"title": "Transfer"/)).toBeInTheDocument();
    const result = screen.getByRole("region", { name: "Result" });
    expect(within(result).getByText("wallets.domain.Receipt")).toBeInTheDocument();
    expect(within(result).getByText("No schema: Receipt is not serializable")).toBeInTheDocument();
  });

  it("shows its handler with what the parameters get and the middlewares and guards that run, in order", async () => {
    await openPage("/commands/transfer", WALLETS);

    const handler = screen.getByRole("region", { name: "Handler" });
    expect(within(handler).getByText("wallets.logic.transfer")).toBeInTheDocument();
    expect(within(handler).getByText("Debits the sender first.")).toBeInTheDocument();
    expect(within(fact("Arguments")).getByRole("link", { name: "current_user" })).toHaveAttribute(
      "href",
      catalogHref("guard-current_user"),
    );
    expect(within(fact("Arguments")).getByText("message")).not.toHaveAttribute("href");

    const middlewares = within(fact("Middlewares")).getAllByRole("listitem");
    expect(middlewares.map((item) => item.textContent)).toEqual(["audit Logs the message.", "transfer.retry"]);
    expect(within(fact("Middlewares")).getByRole("link", { name: "transfer.retry" })).toHaveAttribute(
      "href",
      catalogHref("message-middleware-transfer.retry"),
    );
    const guards = within(fact("Guards")).getAllByRole("listitem");
    expect(guards.map((item) => item.textContent)).toEqual([
      "current_session wallets.Session",
      "current_user wallets.User",
    ]);
    expect(within(fact("Inputs")).getByRole("link", { name: "access_token" })).toHaveAttribute(
      "href",
      catalogHref("input-access_token"),
    );
  });

  it("links the events it publishes to their pages", async () => {
    await openPage("/commands/transfer", WALLETS);

    expect(within(fact("Publishes")).getByRole("link", { name: "transfer_made" })).toHaveAttribute(
      "href",
      `${WEB_PATH}/events/transfer_made${MANIFEST_QUERY}`,
    );
  });

  it("leaves out what its handler does not have", async () => {
    await openPage("/commands/register", buildManifest({ commands: [buildCommand("register")] }));

    expect(screen.getByText("Function", { selector: "dt" })).toBeInTheDocument();
    for (const term of ["Arguments", "Middlewares", "Guards", "Inputs", "Publishes"]) {
      expect(screen.queryByText(term, { selector: "dt" })).not.toBeInTheDocument();
    }
  });

  it("opens in the catalog the guard it links to", async () => {
    const { user } = await openPage("/commands/transfer", WALLETS);

    await user.click(within(fact("Guards")).getByRole("link", { name: "current_session" }));

    expect(screen.queryByRole("heading", { level: 2, name: "Command transfer" })).not.toBeInTheDocument();
    expect(document.getElementById("guard-current_session")).toHaveAttribute("open");
  });
});

describe("Query", () => {
  it("has no mode of execution and publishes nothing", async () => {
    await openPage(
      "/queries/me",
      buildManifest({ queries: [buildQuery("me", { result: "wallets.domain.User" })], guards: [buildGuard("user")] }),
    );

    expect(screen.getByRole("heading", { level: 2, name: "Query me" })).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Result" })).getByText("wallets.domain.User")).toBeInTheDocument();
    expect(screen.queryByText("Execution", { selector: "dt" })).not.toBeInTheDocument();
    expect(screen.queryByText("Publishes", { selector: "dt" })).not.toBeInTheDocument();
  });
});

describe("Event", () => {
  it("shows its handlers with their middlewares and events, each at its anchor", async () => {
    await openPage("/events/transfer_made", WALLETS);

    expect(screen.getByRole("heading", { level: 2, name: "Event transfer_made" })).toBeInTheDocument();
    expect(
      within(screen.getByRole("region", { name: "Message" })).getByText(/"title": "TransferMade"/),
    ).toBeInTheDocument();

    const notify = screen.getByRole("region", { name: "notify_recipient staged" });
    expect(notify).toHaveAttribute("id", "handler-notify_recipient");
    expect(within(notify).getByText("Emails the recipient.")).toBeInTheDocument();
    expect(within(notify).getByRole("link", { name: "audit" })).toBeInTheDocument();
    expect(within(notify).getByRole("link", { name: "recipient_notified" })).toHaveAttribute(
      "href",
      `${WEB_PATH}/events/recipient_notified${MANIFEST_QUERY}`,
    );
    expect(screen.getByRole("region", { name: "record_activity" })).toBeInTheDocument();
  });

  it("links the commands that publish it to their pages", async () => {
    await openPage("/events/transfer_made", WALLETS);

    const publishers = screen.getByRole("region", { name: "Published by" });
    expect(within(publishers).getByRole("link", { name: "transfer" })).toHaveAttribute(
      "href",
      `${WEB_PATH}/commands/transfer${MANIFEST_QUERY}`,
    );
  });

  it("links the handlers that publish it to their places on the pages of their events", async () => {
    await openPage("/events/recipient_notified", WALLETS);

    expect(screen.getByText("No schema: No serializer for RecipientNotified")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Handlers" })).not.toBeInTheDocument();
    const publishers = screen.getByRole("region", { name: "Published by" });
    expect(within(publishers).getByRole("link", { name: "transfer_made.notify_recipient" })).toHaveAttribute(
      "href",
      `${WEB_PATH}/events/transfer_made${MANIFEST_QUERY}#handler-notify_recipient`,
    );
  });
});

describe("Effect", () => {
  it("shows its category and links what its handler gets to the dependencies", async () => {
    await openPage(
      "/effects/send_email",
      buildManifest({
        effects: [
          buildEffect("send_email", {
            doc: "Sends an email.",
            type: "wallets.effects.SendEmail",
            version: 3,
            category: "ExternalWriteEffect",
            handler: buildFunction("wallets.effects.send", {
              arguments: [
                { parameter: "mailer", dependency: "mailer" },
                { parameter: "effect", dependency: "effect" },
              ],
            }),
            middlewares: ["timeout"],
          }),
        ],
        effect_middlewares: [{ name: "timeout", function: buildFunction("wallets.timeout", { doc: "Gives up." }) }],
        dependencies: [buildDependency("effect", { lifetime: "effect", factory: null }), buildDependency("mailer")],
      }),
    );

    expect(screen.getByRole("heading", { level: 2, name: "Effect send_email" })).toBeInTheDocument();
    expect(screen.getByText("Sends an email.")).toBeInTheDocument();
    expect(fact("Version")).toHaveTextContent("3");
    expect(fact("Category")).toHaveTextContent("ExternalWriteEffect");
    expect(screen.getByRole("link", { name: "mailer" })).toHaveAttribute("href", catalogHref("dependency-mailer"));
    expect(screen.getByRole("link", { name: "effect" })).toHaveAttribute("href", catalogHref("dependency-effect"));
    expect(within(fact("Middlewares")).getByRole("listitem")).toHaveTextContent("timeout Gives up.");
    expect(screen.getByRole("link", { name: "timeout" })).toHaveAttribute(
      "href",
      catalogHref("effect-middleware-timeout"),
    );
  });
});

describe("Declaration page", () => {
  it("tells when the manifest has no such declaration and leads to the catalog", async () => {
    await openPage("/commands/close_wallet", WALLETS);

    expect(screen.getByText(/The manifest has no command/)).toHaveTextContent(
      "The manifest has no command close_wallet.",
    );
    expect(screen.getByRole("link", { name: "Open the catalog" })).toHaveAttribute(
      "href",
      `${WEB_PATH}${MANIFEST_QUERY}`,
    );
  });

  it("opens from the catalog and leads back to it by the name of the role, on the same manifest", async () => {
    const { user } = await openPage("", WALLETS);
    expect(screen.queryByRole("link", { name: "web" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("link", { name: "transfer" }));
    expect(screen.getByRole("heading", { level: 2, name: "Command transfer" })).toBeInTheDocument();

    await user.click(screen.getByRole("link", { name: "web" }));
    expect(screen.getByRole("link", { name: "transfer" })).toHaveAttribute(
      "href",
      `${WEB_PATH}/commands/transfer${MANIFEST_QUERY}`,
    );
  });
});
