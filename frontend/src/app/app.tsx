import type { ReactElement } from "react";
import type { DataRouter } from "react-router";
import { RouterProvider } from "react-router/dom";

import { ManifestCache } from "@/entities/manifest/manifest-cache";
import { ManifestCacheContext } from "@/entities/manifest/manifest-context";
import { MetricsContext } from "@/entities/metrics/metrics-context";
import { MetricsStore } from "@/entities/metrics/metrics-store";
import { OperationsContext } from "@/entities/operations/operations-context";
import { OperationsStore } from "@/entities/operations/operations-store";
import { RegistryContext } from "@/entities/registry/registry-context";
import { RegistryStore } from "@/entities/registry/registry-store";
import { runningHashes } from "@/entities/registry/registry-tree";
import { ExecutionContext } from "@/features/execution/hooks/execution-context";
import { ExecutionStore } from "@/features/execution/stores/execution-store";
import type { RpcClient } from "@/lib/rpc-client";

/**
 * The app over the client of the server: the browser and the tests build it here and differ only in the client and
 * the router. Call it once per client: it subscribes the stores of the app to the client.
 */
export function createApp(rpc: RpcClient, router: DataRouter): ReactElement {
  const registry = new RegistryStore(rpc);
  const manifests = new ManifestCache(rpc);
  const metrics = new MetricsStore(rpc);
  const operations = new OperationsStore(rpc);
  const executions = new ExecutionStore(rpc);
  // A failed request of a manifest can succeed only once some instance runs its hash again.
  registry.subscribe(() => {
    const { snapshot } = registry.getState();
    if (snapshot !== null) {
      manifests.forgetFailures(runningHashes(snapshot.registry));
    }
  });
  return (
    <RegistryContext value={registry}>
      <ManifestCacheContext value={manifests}>
        <MetricsContext value={metrics}>
          <OperationsContext value={operations}>
            <ExecutionContext value={executions}>
              <RouterProvider router={router} />
            </ExecutionContext>
          </OperationsContext>
        </MetricsContext>
      </ManifestCacheContext>
    </RegistryContext>
  );
}
