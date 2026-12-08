import type { RouteObject } from "react-router";

import { Layout } from "@/app/layout";
import { Applications } from "@/app/routes/applications";
import { NotFound } from "@/app/routes/not-found";
import { RoleLayout } from "@/app/routes/role";
import { RoleCatalog } from "@/app/routes/role-catalog";
import { RouteStub } from "@/app/routes/route-stub";
import { DECLARATION_SEGMENTS, ROLE_PATH } from "@/config/paths";

/** The routes of the app: the browser router of `main.tsx` and the memory router of the tests share them. */
export const routes: RouteObject[] = [
  {
    element: <Layout />,
    children: [
      { index: true, element: <Applications /> },
      {
        path: ROLE_PATH,
        element: <RoleLayout />,
        children: [
          { index: true, element: <RoleCatalog /> },
          { path: `${DECLARATION_SEGMENTS.command}/:name`, element: <RouteStub title="Command" /> },
          { path: `${DECLARATION_SEGMENTS.query}/:name`, element: <RouteStub title="Query" /> },
          { path: `${DECLARATION_SEGMENTS.event}/:name`, element: <RouteStub title="Event" /> },
          { path: `${DECLARATION_SEGMENTS.effect}/:name`, element: <RouteStub title="Effect" /> },
          { path: "graph", element: <RouteStub title="Execution graph" /> },
          { path: "di", element: <RouteStub title="DI graph" /> },
        ],
      },
      { path: "*", element: <NotFound /> },
    ],
  },
];
