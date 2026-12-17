import type { StepError } from "@/protocol.gen";

/** The type, then the text as Python prints the last line of a traceback. */
export function formatError({ type, message }: StepError): string {
  return message === "" ? type : `${type}: ${message}`;
}
