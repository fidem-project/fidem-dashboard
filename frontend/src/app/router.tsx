import { createBrowserRouter } from "react-router";

import { Layout } from "@/app/layout";
import { NotFound } from "@/app/routes/not-found";
import { RouteStub } from "@/app/routes/route-stub";

export const router = createBrowserRouter([
  {
    element: <Layout />,
    children: [
      { index: true, element: <RouteStub title="Applications" /> },
      {
        path: "apps/:app/:version/:role",
        children: [
          { index: true, element: <RouteStub title="Role catalog" /> },
          { path: "commands/:name", element: <RouteStub title="Command" /> },
          { path: "queries/:name", element: <RouteStub title="Query" /> },
          { path: "events/:name", element: <RouteStub title="Event" /> },
          { path: "effects/:name", element: <RouteStub title="Effect" /> },
          { path: "graph", element: <RouteStub title="Execution graph" /> },
          { path: "di", element: <RouteStub title="DI graph" /> },
        ],
      },
      { path: "*", element: <NotFound /> },
    ],
  },
]);
