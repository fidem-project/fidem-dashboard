import { fileURLToPath } from "node:url";

import babel from "@rolldown/plugin-babel";
import tailwindcss from "@tailwindcss/vite";
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// `make dev` starts the server with the same variable, otherwise the server listens on its default port.
const serverUrl = `ws://127.0.0.1:${process.env.FIDEM_DASHBOARD_PORT ?? "8000"}`;

export default defineConfig({
  plugins: [react(), babel({ presets: [reactCompilerPreset()] }), tailwindcss()],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  server: {
    strictPort: true,
    // Without changeOrigin the proxy keeps Host, so the server sees it equal to Origin and accepts the frontend.
    proxy: {
      "/api": { target: serverUrl, ws: true },
      "/agent": { target: serverUrl, ws: true },
    },
  },
  test: {
    // The first tests come with the graphs, until then the configured runner checks nothing.
    passWithNoTests: true,
  },
});
