import type { RouteObject } from "react-router";

import { Layout } from "@/app/layout";
import { Applications } from "@/app/routes/applications";
import { NotFound } from "@/app/routes/not-found";
import { RouteStub } from "@/app/routes/route-stub";
import { ROLE_PATH } from "@/config/paths";

/** The routes of the app: the browser router of `main.tsx` and the memory router of the tests share them. */
export const routes: RouteObject[] = [
  {
    element: <Layout />,
    children: [
      { index: true, element: <Applications /> },
      {
        path: ROLE_PATH,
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
];
