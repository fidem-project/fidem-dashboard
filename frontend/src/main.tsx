import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "react-router/dom";

import { router } from "@/app/router";
import "@/index.css";

const container = document.getElementById("root");
if (container === null) {
  throw new Error("index.html has no element with id root");
}

createRoot(container).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
