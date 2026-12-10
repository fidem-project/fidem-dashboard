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
import { WEB_PATH } from "@/testing/build-registry";
import { openRolePage } from "@/testing/render-app";

const HASH = "9f2c4e1a7b3d5f6071e2";
const MANIFEST_QUERY = manifestSearch(HASH);

function openPage(page: string, manifest: Manifest) {
  return openRolePage(page, HASH, manifest);
}

/** The value of a term of the facts of the page or of a part of it. */
function fact(term: string, container: HTMLElement = document.body): HTMLElement {
  const value = within(container).getByText(term, { selector: "dt" }).nextElementSibling;
  if (!(value instanceof HTMLElement)) {
    throw new Error(`The term ${term} has no value`);
  }
  return value;
}

/** The steps of the run order of the handler with the label, each as its kind and label. */
function runOrder(label: string, container: HTMLElement = document.body): string[] {
  return within(runOrderList(label, container))
    .getAllByRole("listitem")
    .map((step) => [...step.querySelectorAll("p")].map((line) => line.textContent).join(" "));
}

function runOrderList(label: string, container: HTMLElement = document.body): HTMLElement {
  return within(container).getByRole("list", { name: `Run order of ${label}` });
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
    { name: "audit", function: buildFunction("wallets.audit") },
    { name: "transfer.retry", function: buildFunction("wallets.retry") },
  ],
  guards: [buildGuard("current_session"), buildGuard("current_user")],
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

  it("shows its handler with what the parameters get", async () => {
    await openPage("/commands/transfer", WALLETS);

    const handler = screen.getByRole("region", { name: "Handler" });
    expect(within(handler).getByText("wallets.logic.transfer")).toBeInTheDocument();
    expect(within(handler).getByText("Debits the sender first.")).toBeInTheDocument();
    expect(within(fact("Arguments")).getByRole("link", { name: "current_user" })).toHaveAttribute(
      "href",
      catalogHref("guard-current_user"),
    );
    expect(within(fact("Arguments")).getByText("message")).not.toHaveAttribute("href");
  });

  it("runs the inputs, the guards, the middlewares from the outer one and the handler, in order", async () => {
    await openPage("/commands/transfer", WALLETS);

    const handler = screen.getByRole("region", { name: "Handler" });
    expect(within(handler).getByRole("heading", { name: "Run order" })).toBeInTheDocument();
    expect(runOrder("transfer", handler)).toEqual([
      "input access_token",
      "guard current_session",
      "guard current_user",
      "message middleware audit",
      "message middleware transfer.retry",
      "handler transfer",
    ]);
  });

  it("links the steps of the run order to the catalog, and not the handler, which is the page", async () => {
    await openPage("/commands/transfer", WALLETS);

    const steps = runOrderList("transfer");
    expect(within(steps).getByRole("link", { name: "access_token" })).toHaveAttribute(
      "href",
      catalogHref("input-access_token"),
    );
    expect(within(steps).getByRole("link", { name: "current_user" })).toHaveAttribute(
      "href",
      catalogHref("guard-current_user"),
    );
    expect(within(steps).getByRole("link", { name: "transfer.retry" })).toHaveAttribute(
      "href",
      catalogHref("message-middleware-transfer.retry"),
    );
    expect(within(steps).queryByRole("link", { name: "transfer" })).not.toBeInTheDocument();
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
    for (const term of ["Arguments", "Publishes"]) {
      expect(screen.queryByText(term, { selector: "dt" })).not.toBeInTheDocument();
    }
    expect(runOrder("register")).toEqual(["handler register"]);
  });

  it("opens in the catalog the guard it links to", async () => {
    const { user } = await openPage("/commands/transfer", WALLETS);

    await user.click(within(runOrderList("transfer")).getByRole("link", { name: "current_session" }));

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
  it("shows its handlers with what runs for them and their events, each at its anchor", async () => {
    await openPage("/events/transfer_made", WALLETS);

    expect(screen.getByRole("heading", { level: 2, name: "Event transfer_made" })).toBeInTheDocument();
    expect(
      within(screen.getByRole("region", { name: "Message" })).getByText(/"title": "TransferMade"/),
    ).toBeInTheDocument();

    const notify = screen.getByRole("region", { name: "notify_recipient staged" });
    expect(notify).toHaveAttribute("id", "handler-notify_recipient");
    expect(within(notify).getByText("Emails the recipient.")).toBeInTheDocument();
    expect(runOrder("transfer_made.notify_recipient", notify)).toEqual([
      "message middleware audit",
      "handler transfer_made.notify_recipient",
    ]);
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
  it("shows its category, links what its handler gets to the dependencies and tells what runs for it", async () => {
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
        effect_middlewares: [{ name: "timeout", function: buildFunction("wallets.timeout") }],
        dependencies: [buildDependency("effect", { lifetime: "effect", factory: null }), buildDependency("mailer")],
      }),
    );

    expect(screen.getByRole("heading", { level: 2, name: "Effect send_email" })).toBeInTheDocument();
    expect(screen.getByText("Sends an email.")).toBeInTheDocument();
    expect(fact("Version")).toHaveTextContent("3");
    expect(fact("Category")).toHaveTextContent("ExternalWriteEffect");
    expect(within(fact("Arguments")).getByRole("link", { name: "mailer" })).toHaveAttribute(
      "href",
      catalogHref("dependency-mailer"),
    );
    expect(within(fact("Arguments")).getByRole("link", { name: "effect" })).toHaveAttribute(
      "href",
      catalogHref("dependency-effect"),
    );
    expect(runOrder("the effect send_email")).toEqual([
      "effect middleware timeout",
      "dependency · application mailer",
      "handler send_email",
    ]);
    const steps = runOrderList("the effect send_email");
    expect(within(steps).getByRole("link", { name: "timeout" })).toHaveAttribute(
      "href",
      catalogHref("effect-middleware-timeout"),
    );
    expect(within(steps).getByRole("link", { name: "mailer" })).toHaveAttribute(
      "href",
      catalogHref("dependency-mailer"),
    );
    expect(within(steps).queryByRole("link", { name: "send_email" })).not.toBeInTheDocument();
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
