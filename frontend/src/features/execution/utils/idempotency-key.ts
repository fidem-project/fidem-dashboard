import { randomUuid } from "@/features/execution/utils/random-uuid";

/**
 * The idempotency keys of a command. A run with the key and the message of an earlier one repeats it: the writes the
 * earlier run has made are skipped. So the key belongs to the text of the message, see `keyOfMessage`.
 */
export interface IdempotencyKeys {
  /** The key the user typed for any message, `null` without one. */
  readonly typed: string | null;
  /** A generated key that no run has had. */
  readonly unused: string;
  /** Every run in order: the user may come back to any message that has failed. */
  readonly runs: readonly KeyedRun[];
}

interface KeyedRun {
  readonly message: string;
  readonly key: string;
  /** Whether the next run of the message repeats this one: it has not succeeded, and no new key was asked for. */
  readonly isRepeated: boolean;
}

export function generatedKeys(): IdempotencyKeys {
  return { typed: null, unused: randomUuid(), runs: [] };
}

/** The key of the next run: a message that has not succeeded repeats its run, any other is another operation. */
export function keyOfMessage({ typed, unused, runs }: IdempotencyKeys, message: string): string {
  const lastRun = runs.findLast((run) => run.message === message);
  return typed ?? (lastRun?.isRepeated === true ? lastRun.key : unused);
}

/** Whether the key of the message has run with another one: its writes would be skipped for this message. */
export function isKeyOfAnotherMessage(keys: IdempotencyKeys, message: string): boolean {
  const key = keyOfMessage(keys, message);
  return keys.runs.some((run) => run.key === key && run.message !== message);
}

export function keysAfterSend(keys: IdempotencyKeys, message: string): IdempotencyKeys {
  return {
    ...keys,
    unused: randomUuid(),
    runs: [...keys.runs, { message, key: keyOfMessage(keys, message), isRepeated: true }],
  };
}

/** After a success the same message is another operation too. */
export function keysAfterSuccess(keys: IdempotencyKeys, message: string): IdempotencyKeys {
  return { ...keys, runs: keys.runs.map((run) => (run.message === message ? { ...run, isRepeated: false } : run)) };
}

/** A new key for the message instead of the typed one or the one of its run. The other messages keep theirs. */
export function keysWithNewKey(keys: IdempotencyKeys, message: string): IdempotencyKeys {
  return { ...keysAfterSuccess(keys, message), typed: null, unused: randomUuid() };
}
