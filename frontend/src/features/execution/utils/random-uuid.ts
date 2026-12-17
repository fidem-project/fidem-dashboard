/** A random UUID of version 4. `crypto.randomUUID` is missing on a page opened over HTTP from another host. */
export function randomUuid(): string {
  const digits = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte, index) =>
    withVersionBits(byte, index).toString(16).padStart(2, "0"),
  ).join("");
  return digits.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
}

/** RFC 9562: the version is in the high bits of byte 6, the variant is in those of byte 8. */
function withVersionBits(byte: number, index: number): number {
  switch (index) {
    case 6:
      return (byte & 0x0f) | 0x40;
    case 8:
      return (byte & 0x3f) | 0x80;
    default:
      return byte;
  }
}
