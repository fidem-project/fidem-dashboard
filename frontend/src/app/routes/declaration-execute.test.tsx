import { act, screen, within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { instanceOperationsPath, manifestSearch, operationPath } from "@/config/paths";
import type { ErrorObject, ExecuteResult, Registry } from "@/protocol.gen";
import { buildCommand, buildInput, buildManifest, buildQuery } from "@/testing/build-manifest";
import { CONNECTED_AT } from "@/testing/build-operations";
import { buildRoleManifest, registryOfWeb, WEB_PATH } from "@/testing/build-registry";
import { openRolePage } from "@/testing/render-app";

const HASH = "9f2c4e1a7b3d5f6071e2";
const ROLE = { app: "wallets", version: "1.4.0", role: "web" };
const INSTANCE = "web-1:41";

const TRANSFER_SCHEMA = {
  type: "object",
  properties: { recipient: { type: "string" }, amount: { type: "integer" } },
  required: ["recipient", "amount"],
};
const TOKEN_SCHEMA = {
  type: "object",
  properties: { raw: { anyOf: [{ type: "string" }, { type: "null" }] } },
  required: ["raw"],
};

const WALLETS = buildManifest({
  commands: [
    buildCommand("transfer", { version: 2, schema: TRANSFER_SCHEMA, inputs: ["access_token"] }),
    buildCommand("close_day", { schema: { type: "object" } }),
  ],
  queries: [buildQuery("me", { schema: { type: "object" }, inputs: ["access_token"] })],
  inputs: [buildInput("access_token", { schema: TOKEN_SCHEMA })],
});

const RESULT: ExecuteResult = { result: { id: 7 }, result_error: null, message_id: "message-1", operation: 42 };

/** `web` running the instances, which allow the execution. */
function registryOf(instanceIds: readonly string[], connectedAt = CONNECTED_AT): Registry {
  return registryOfWeb(buildRoleManifest(HASH, instanceIds, { allowExecute: true, connectedAt }));
}

const RUNNING = registryOf([INSTANCE]);

async function openPage(page: string, registry = RUNNING) {
  return await openRolePage(page, HASH, WALLETS, registry);
}

type App = Awaited<ReturnType<typeof openPage>>;

async function goTo({ router }: App, path: string) {
  await act(async () => {
    await router.navigate(path);
  });
}

function section(): HTMLElement {
  return screen.getByRole("region", { name: "Execute" });
}

function field(name: string): HTMLElement {
  return within(section()).getByRole("textbox", { name });
}

function keyValue(): string {
  // The key is in an `<input>`.
  return (field("Idempotency key") as HTMLInputElement).value;
}

function button(): HTMLElement {
  return within(section()).getByRole("button", { name: /^Execute/ });
}

/** Replaces the text of the field. Typing would treat braces as keys, so the text is pasted. */
async function fill(user: UserEvent, name: string, text: string) {
  await user.clear(field(name));
  await user.paste(text);
}

/** Runs the command of the open page and fails it with the error. */
async function executeAndFail({ user, server }: App, error: ErrorObject) {
  await user.click(button());
  await server.answerExecute({ error });
}

function status(): HTMLElement {
  return within(section()).getByRole("status");
}

describe("Execute section", () => {
  it("runs the command with its message, inputs and idempotency key on the instance", async () => {
    const { user, server } = await openPage("/commands/transfer");
    await fill(user, "Message", '{"recipient":"bob","amount":30}');
    await fill(user, "Input access_token", '{"raw":"alice-token"}');
    const key = keyValue();

    await user.click(button());

    expect(server.executions).toEqual([
      {
        instance: INSTANCE,
        connected_at: CONNECTED_AT,
        execute: {
          name: "transfer",
          version: 2,
          message: { recipient: "bob", amount: 30 },
          inputs: { access_token: { raw: "alice-token" } },
          idempotency_key: key,
        },
      },
    ]);
  });

  it("starts the fields from the schemas", async () => {
    await openPage("/commands/transfer");

    expect(field("Message")).toHaveValue('{\n  "recipient": "",\n  "amount": 0\n}');
    expect(field("Input access_token")).toHaveValue('{\n  "raw": ""\n}');
  });

  it("runs a query without an idempotency key", async () => {
    const { user, server } = await openPage("/queries/me");

    expect(within(section()).queryByRole("textbox", { name: "Idempotency key" })).not.toBeInTheDocument();
    await user.click(within(section()).getByRole("button", { name: "Execute query" }));

    expect(server.executions[0]?.execute).toEqual({
      name: "me",
      version: 1,
      message: {},
      inputs: { access_token: { raw: "" } },
    });
  });

  it("keeps large integers exact in the message and in the result", async () => {
    const { user, server } = await openPage("/commands/close_day");
    await fill(user, "Message", '{"day":1234567890123456789}');

    await user.click(button());
    expect(JSON.stringify(server.executions[0]?.execute.message)).toBe('{"day":1234567890123456789}');
    await server.answerExecute({ result: { ...RESULT, result: JSON.rawJSON("9876543210987654321") } });

    expect(within(section()).getByText("9876543210987654321")).toBeInTheDocument();
  });

  it("is absent while no instance of the manifest allows the execution", async () => {
    const registry = registryOfWeb(
      buildRoleManifest(HASH, [INSTANCE]),
      buildRoleManifest("another-hash", ["web-2:42"], { allowExecute: true }),
    );
    await openPage("/commands/transfer", registry);

    expect(screen.getByRole("region", { name: "Result" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Execute" })).not.toBeInTheDocument();
  });
});

describe("Instance", () => {
  it("offers the instances that allow the execution and runs on the chosen one", async () => {
    const { user, server } = await openPage("/commands/close_day", registryOf([INSTANCE, "web-2:42"]));

    await user.click(within(section()).getByRole("combobox", { name: "Instance" }));
    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual([
      "Any instance",
      INSTANCE,
      "web-2:42",
    ]);
    await user.click(screen.getByRole("option", { name: "web-2:42" }));
    await user.click(button());

    expect(server.executions[0]?.instance).toBe("web-2:42");
  });

  it("runs on the connection of the latest snapshot", async () => {
    const { user, server } = await openPage("/commands/close_day");
    const reconnectedAt = "2026-12-17T11:00:00.000Z";
    await server.sendRegistry(registryOf([INSTANCE], reconnectedAt));

    await user.click(button());

    expect(server.executions[0]?.connected_at).toBe(reconnectedAt);
  });

  it("stays chosen once it is gone, and the command does not go elsewhere", async () => {
    const { user, server } = await openPage("/commands/close_day", registryOf([INSTANCE, "web-2:42"]));
    await user.click(within(section()).getByRole("combobox", { name: "Instance" }));
    await user.click(screen.getByRole("option", { name: "web-2:42" }));

    await server.sendRegistry(RUNNING);
    await user.click(button());

    expect(within(section()).getByRole("combobox", { name: "Instance" })).toHaveTextContent("web-2:42");
    expect(button()).toHaveAccessibleDescription("Instance web-2:42 is not available: choose another one.");
    expect(server.executions).toEqual([]);
  });
});

describe("Execute button", () => {
  it.each([
    ["a text that is not JSON", "{", "Fix the message."],
    ["a message that is not an object", "[]", "Fix the message."],
  ])("is off with %s", async (_case, text, reason) => {
    const { user, server } = await openPage("/commands/transfer");
    await fill(user, "Message", text);

    await user.click(button());

    expect(button()).toHaveAttribute("aria-disabled", "true");
    expect(button()).toHaveAccessibleDescription(reason);
    expect(field("Message")).toBeInvalid();
    expect(server.executions).toEqual([]);
  });

  it("is off with an input that is not JSON", async () => {
    const { user } = await openPage("/commands/transfer");
    await fill(user, "Input access_token", "alice-token");

    expect(button()).toHaveAccessibleDescription("Fix the input access_token.");
    expect(field("Input access_token")).toHaveAccessibleDescription(/Not JSON/);
  });

  it("is off with an empty idempotency key", async () => {
    const { user } = await openPage("/commands/transfer");
    await user.clear(field("Idempotency key"));

    expect(button()).toHaveAccessibleDescription("The idempotency key is empty.");
  });

  it("is off without a connection to the server", async () => {
    const { server } = await openPage("/commands/transfer");
    server.dropConnection();

    expect(button()).toHaveAccessibleDescription("There is no connection to the server.");
  });

  it("is off while the command runs, so a second press does not run it twice", async () => {
    const { user, server } = await openPage("/commands/transfer");

    await user.click(button());
    await user.click(button());

    expect(button()).toHaveAccessibleDescription("The command is running.");
    expect(button()).toHaveFocus();
    expect(server.executions).toHaveLength(1);
  });

  it("is off once no instance allows the execution, and the edits stay", async () => {
    const { user, server } = await openPage("/commands/transfer");
    await fill(user, "Message", '{"amount":30}');

    await server.sendRegistry(registryOfWeb(buildRoleManifest(HASH, [INSTANCE])));

    expect(field("Message")).toHaveValue('{"amount":30}');
    expect(button()).toHaveAccessibleDescription("No connected instance with this code allows the execution.");
  });
});

describe("Outcome", () => {
  it("shows the instance and its operations while the command runs", async () => {
    const { user } = await openPage("/commands/transfer");

    await user.click(button());

    expect(status()).toHaveTextContent(`Running on ${INSTANCE}…`);
    expect(within(section()).getByRole("link", { name: `Operations of ${INSTANCE}` })).toHaveAttribute(
      "href",
      instanceOperationsPath(ROLE, INSTANCE),
    );
  });

  it("shows the result and the link to the operation", async () => {
    const { user, server } = await openPage("/commands/transfer");

    await user.click(button());
    await server.answerExecute({ result: RESULT });

    expect(status()).toHaveTextContent(`Succeeded on ${INSTANCE}`);
    expect(within(section()).getByText(/"id": 7/)).toBeInTheDocument();
    expect(within(section()).getByText("message-1")).toBeInTheDocument();
    expect(within(section()).getByRole("link", { name: "#42" })).toHaveAttribute(
      "href",
      operationPath(ROLE, INSTANCE, CONNECTED_AT, 42),
    );
  });

  it("tells why a successful command has no result to show", async () => {
    const { user, server } = await openPage("/commands/transfer");

    await user.click(button());
    await server.answerExecute({ result: { ...RESULT, result: null, result_error: "The JSON is too long" } });

    expect(status()).toHaveTextContent("Succeeded");
    expect(within(section()).getByText("No result to show: The JSON is too long")).toBeInTheDocument();
  });

  it("shows the exception of a failed operation and the link to it", async () => {
    const app = await openPage("/commands/transfer");

    await executeAndFail(app, {
      code: -32005,
      message: "Operation failed",
      data: { type: "wallets.NoFundsError", message: "Not enough money", message_id: "message-1", operation: 42 },
    });

    expect(status()).toHaveTextContent(`Failed on ${INSTANCE}`);
    expect(within(section()).getByText("wallets.NoFundsError: Not enough money")).toBeInTheDocument();
    expect(within(section()).getByRole("link", { name: "#42" })).toBeInTheDocument();
  });

  it("has no link to an operation that has not started", async () => {
    const app = await openPage("/commands/transfer");

    await executeAndFail(app, {
      code: -32005,
      message: "Operation failed",
      data: { type: "RuntimeError", message: "Closed", message_id: null, operation: null },
    });

    expect(status()).toHaveTextContent("Failed");
    expect(within(section()).queryByRole("link")).not.toBeInTheDocument();
  });

  it.each([-32602, -32002, -32004, -32006])("tells that nothing has run on the error %i", async (code) => {
    const app = await openPage("/commands/transfer");

    await executeAndFail(app, { code, message: "The reason of the server" });

    expect(status()).toHaveTextContent(`Not executed on ${INSTANCE}`);
    expect(within(section()).getByText("The reason of the server")).toBeInTheDocument();
  });

  it.each([-32007, -32603, -32000])("tells that the operation may have run on the error %i", async (code) => {
    const app = await openPage("/commands/transfer");

    await executeAndFail(app, { code, message: "The reason of the server" });

    expect(status()).toHaveTextContent(`Outcome unknown on ${INSTANCE}`);
    expect(within(section()).getByText("The reason of the server")).toBeInTheDocument();
    expect(within(section()).getByRole("link", { name: `Operations of ${INSTANCE}` })).toBeInTheDocument();
  });

  it("is unknown when the connection to the server is lost before the answer", async () => {
    const { user, server } = await openPage("/commands/transfer");

    await user.click(button());
    server.dropConnection();

    expect(await within(section()).findByText(/^Outcome unknown/)).toBeInTheDocument();
  });
});

describe("Idempotency key", () => {
  it("stays after a failure, so the same message repeats the command", async () => {
    const app = await openPage("/commands/transfer");
    const key = keyValue();

    await executeAndFail(app, { code: -32007, message: "Execution outcome unknown" });
    await app.user.click(button());

    expect(app.server.executions.map(({ execute }) => execute.idempotency_key)).toEqual([key, key]);
  });

  it("stays when only an input is edited after a failure", async () => {
    const app = await openPage("/commands/transfer");
    const key = keyValue();
    await executeAndFail(app, { code: -32007, message: "Execution outcome unknown" });

    await fill(app.user, "Input access_token", '{"raw":"another-token"}');

    expect(keyValue()).toBe(key);
  });

  it("changes when the sent message is edited", async () => {
    const app = await openPage("/commands/transfer");
    const key = keyValue();
    await executeAndFail(app, { code: -32007, message: "Execution outcome unknown" });

    await fill(app.user, "Message", '{"amount":31}');

    expect(keyValue()).not.toBe(key);
  });

  it("comes back with a failed message after another one has succeeded", async () => {
    const app = await openPage("/commands/transfer");
    const { user, server } = app;
    await fill(user, "Message", '{"amount":30}');
    const key = keyValue();
    await executeAndFail(app, { code: -32007, message: "Execution outcome unknown" });
    await fill(user, "Message", '{"amount":50}');
    await user.click(button());
    await server.answerExecute({ result: RESULT });

    await fill(user, "Message", '{"amount":30}');

    expect(keyValue()).toBe(key);
  });

  it("warns that a typed key has run with another message", async () => {
    const { user, server } = await openPage("/commands/transfer");
    await fill(user, "Idempotency key", "my-key");
    await user.click(button());
    await server.answerExecute({ result: RESULT });
    expect(field("Idempotency key")).not.toHaveAccessibleDescription(/another message/);

    await fill(user, "Message", '{"amount":50}');

    expect(field("Idempotency key")).toHaveAccessibleDescription(/This key has already run with another message/);
    expect(button()).toHaveAttribute("aria-disabled", "false");
  });

  it("changes after a success", async () => {
    const { user, server } = await openPage("/commands/transfer");
    const key = keyValue();

    await user.click(button());
    await server.answerExecute({ result: RESULT });

    expect(keyValue()).not.toBe(key);
  });

  it("stays after a success when the user typed it, until Generate is pressed", async () => {
    const { user, server } = await openPage("/commands/transfer");
    await fill(user, "Idempotency key", "my-key");

    await user.click(button());
    await server.answerExecute({ result: RESULT });
    expect(keyValue()).toBe("my-key");

    await user.click(within(section()).getByRole("button", { name: "Generate" }));
    expect(keyValue()).toMatch(/^[0-9a-f-]{36}$/);
  });
});

describe("Memory of the tab", () => {
  it("keeps the edits and takes the answer while another page is open", async () => {
    const app = await openPage("/commands/transfer");
    await fill(app.user, "Message", '{"amount":30}');
    await app.user.click(button());

    await goTo(app, `${WEB_PATH}/commands/close_day${manifestSearch(HASH)}`);
    expect(status()).toBeEmptyDOMElement();
    await app.server.answerExecute({ result: RESULT });
    await goTo(app, `${WEB_PATH}/commands/transfer${manifestSearch(HASH)}`);

    expect(field("Message")).toHaveValue('{"amount":30}');
    expect(status()).toHaveTextContent("Succeeded");
  });

  it("shows the running command after a return to its page", async () => {
    const app = await openPage("/commands/transfer");
    await app.user.click(button());

    await goTo(app, "/");
    await goTo(app, `${WEB_PATH}/commands/transfer${manifestSearch(HASH)}`);

    expect(status()).toHaveTextContent("Running");
    expect(button()).toHaveAccessibleDescription("The command is running.");
  });

  it("shares an input among the messages of the application only", async () => {
    const app = await openPage("/commands/transfer");
    const [wallets] = RUNNING.applications;
    if (wallets === undefined) {
      throw new Error("The registry has no application");
    }
    await app.server.sendRegistry({ applications: [{ ...wallets, name: "shop" }, wallets] });
    await fill(app.user, "Input access_token", '{"raw":"alice-token"}');

    await goTo(app, `${WEB_PATH}/queries/me${manifestSearch(HASH)}`);
    expect(field("Input access_token")).toHaveValue('{"raw":"alice-token"}');

    await goTo(app, `/apps/shop/1.4.0/web/queries/me${manifestSearch(HASH)}`);
    expect(field("Input access_token")).toHaveValue('{\n  "raw": ""\n}');
  });
});
