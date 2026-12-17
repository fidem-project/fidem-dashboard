import { describe, expect, it } from "vitest";

import {
  generatedKeys,
  type IdempotencyKeys,
  isKeyOfAnotherMessage,
  keyOfMessage,
  keysAfterSend,
  keysAfterSuccess,
  keysWithNewKey,
} from "@/features/execution/utils/idempotency-key";

const PAY = '{"order_id":"1"}';
const PAY_ANOTHER = '{"order_id":"2"}';

/** The keys after a run of `PAY`, and the key it had. */
function sendPay(keys: IdempotencyKeys = generatedKeys()) {
  return { sentKey: keyOfMessage(keys, PAY), keys: keysAfterSend(keys, PAY) };
}

describe("a generated key", () => {
  it("is a random UUID of version 4", () => {
    const key = keyOfMessage(generatedKeys(), PAY);

    expect(key).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(keyOfMessage(generatedKeys(), PAY)).not.toBe(key);
  });

  it("is the same for every text before the message is sent", () => {
    const keys = generatedKeys();

    expect(keyOfMessage(keys, PAY)).toBe(keyOfMessage(keys, PAY_ANOTHER));
  });

  it("stays for the sent message and is another one for an edited message", () => {
    const { sentKey, keys } = sendPay();

    expect(keyOfMessage(keys, PAY)).toBe(sentKey);
    expect(keyOfMessage(keys, PAY_ANOTHER)).not.toBe(sentKey);
  });

  it("stays for a message that has not succeeded after another one fails or succeeds", () => {
    const { sentKey, keys } = sendPay();

    const afterFailure = keysAfterSend(keys, PAY_ANOTHER);
    const afterSuccess = keysAfterSuccess(afterFailure, PAY_ANOTHER);

    expect(keyOfMessage(afterFailure, PAY)).toBe(sentKey);
    expect(keyOfMessage(afterSuccess, PAY)).toBe(sentKey);
  });

  it("is another one for the same message after a success", () => {
    const { sentKey, keys } = sendPay();

    expect(keyOfMessage(keysAfterSuccess(keys, PAY), PAY)).not.toBe(sentKey);
  });

  it("is another one for the same message after a repeat that succeeded", () => {
    const { sentKey, keys } = sendPay();

    const repeated = keysAfterSend(keys, PAY);

    expect(keyOfMessage(keysAfterSuccess(repeated, PAY), PAY)).not.toBe(sentKey);
  });

  it("stays for a message edited during the run once the run has succeeded", () => {
    const { keys } = sendPay();

    expect(keyOfMessage(keysAfterSuccess(keys, PAY), PAY_ANOTHER)).toBe(keyOfMessage(keys, PAY_ANOTHER));
  });
});

describe("a new key", () => {
  it("replaces the key of the message and leaves those of the others", () => {
    const { sentKey, keys } = sendPay();
    const bothSent = keysAfterSend(keys, PAY_ANOTHER);

    const renewed = keysWithNewKey(bothSent, PAY_ANOTHER);

    expect(keyOfMessage(renewed, PAY_ANOTHER)).not.toBe(keyOfMessage(bothSent, PAY_ANOTHER));
    expect(keyOfMessage(renewed, PAY)).toBe(sentKey);
  });

  it("replaces a typed key", () => {
    expect(keyOfMessage(keysWithNewKey({ ...generatedKeys(), typed: "my-key" }, PAY), PAY)).not.toBe("my-key");
  });
});

describe("a typed key", () => {
  it("stays for an edited message and after a success", () => {
    const { keys } = sendPay({ ...generatedKeys(), typed: "my-key" });

    expect(keyOfMessage(keys, PAY_ANOTHER)).toBe("my-key");
    expect(keyOfMessage(keysAfterSuccess(keys, PAY), PAY)).toBe("my-key");
  });

  it("is of another message once it has run with one, even after a success", () => {
    const { keys } = sendPay({ ...generatedKeys(), typed: "my-key" });
    const succeeded = keysAfterSuccess(keys, PAY);

    expect(isKeyOfAnotherMessage(succeeded, PAY_ANOTHER)).toBe(true);
    expect(isKeyOfAnotherMessage(succeeded, PAY)).toBe(false);
    expect(isKeyOfAnotherMessage({ ...succeeded, typed: "another-key" }, PAY_ANOTHER)).toBe(false);
  });
});
