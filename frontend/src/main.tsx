import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter } from "react-router";

import { createApp } from "@/app/app";
import { routes } from "@/app/router";
import { RpcClient } from "@/lib/rpc-client";
import "@/index.css";

const container = document.getElementById("root");
if (container === null) {
  throw new Error("index.html has no element with id root");
}

// One connection for the whole app, opened here rather than in an effect: Strict Mode runs effects twice.
const scheme = location.protocol === "https:" ? "wss:" : "ws:";
const rpc = new RpcClient({ url: `${scheme}//${location.host}/api` });
const app = createApp(rpc, createBrowserRouter(routes));
rpc.connect();

createRoot(container).render(<StrictMode>{app}</StrictMode>);
