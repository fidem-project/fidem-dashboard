import { useRegistry } from "@/entities/registry/registry-context";

/** The state of the connection to the server, announced politely to screen readers. */
export function ConnectionStatus() {
  const { connection, snapshot, subscribeError } = useRegistry();
  if (subscribeError !== null) {
    return (
      <p role="status" className="text-destructive text-sm">
        Registry unavailable: {subscribeError}
      </p>
    );
  }
  return (
    <p role="status" className="text-muted-foreground text-sm">
      {connection === "connecting" && "Connecting…"}
      {connection === "connected" && "Connected"}
      {connection === "reconnecting" &&
        (snapshot === null
          ? "Reconnecting…"
          : `Reconnecting… Last update at ${snapshot.receivedAt.toLocaleTimeString()}`)}
    </p>
  );
}
