/** The start of the hash that tells the manifests of one role apart: the full hash is 64 hex digits. */
export function shortHash(hash: string): string {
  return hash.slice(0, 12);
}
