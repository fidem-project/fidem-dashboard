import { useRegistry } from "@/entities/registry/registry-context";

/**
 * In place of a page until the first snapshot of the registry. A failed subscription shows its error in the status of
 * the connection instead.
 */
export function RegistryConnecting() {
  const { subscribeError } = useRegistry();
  return subscribeError === null ? <p className="text-muted-foreground">Connecting…</p> : null;
}
