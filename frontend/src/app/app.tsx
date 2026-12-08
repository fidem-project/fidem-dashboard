import type { ReactElement } from "react";
import type { DataRouter } from "react-router";
import { RouterProvider } from "react-router/dom";

import { RegistryContext } from "@/entities/registry/registry-context";
import { RegistryStore } from "@/entities/registry/registry-store";
import type { RpcClient } from "@/lib/rpc-client";

/**
 * The app over the client of the server: the browser and the tests build it here and differ only in the client and
 * the router. Call it once per client: it subscribes the stores of the app to the client.
 */
export function createApp(rpc: RpcClient, router: DataRouter): ReactElement {
  const registry = new RegistryStore(rpc);
  return (
    <RegistryContext value={registry}>
      <RouterProvider router={router} />
    </RegistryContext>
  );
}
