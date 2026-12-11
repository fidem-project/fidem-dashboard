import type { RouteObject } from "react-router";

import { Layout } from "@/app/layout";
import { Applications } from "@/app/routes/applications";
import { DeclarationRoute } from "@/app/routes/declaration";
import { DependencyGraphRoute } from "@/app/routes/dependency-graph";
import { ExecutionGraphRoute } from "@/app/routes/execution-graph";
import { InstanceRoute, InstanceTabsLayout } from "@/app/routes/instance";
import { InstanceLoadRoute } from "@/app/routes/instance-load";
import { InstanceOperationsRoute } from "@/app/routes/instance-operations";
import { NotFound } from "@/app/routes/not-found";
import { OperationRoute } from "@/app/routes/operation";
import { ManifestLayout, RoleLayout } from "@/app/routes/role";
import { RoleCatalog } from "@/app/routes/role-catalog";
import { RoleLoadRoute } from "@/app/routes/role-load";
import {
  DECLARATION_SEGMENTS,
  DEPENDENCY_GRAPH_SEGMENT,
  EXECUTION_GRAPH_SEGMENT,
  INSTANCE_PATH,
  LOAD_SEGMENT,
  OPERATION_SEGMENT,
  OPERATIONS_SEGMENT,
  ROLE_PATH,
} from "@/config/paths";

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
          {
            element: <ManifestLayout />,
            children: [
              { index: true, element: <RoleCatalog /> },
              { path: `${DECLARATION_SEGMENTS.command}/:name`, element: <DeclarationRoute kind="command" /> },
              { path: `${DECLARATION_SEGMENTS.query}/:name`, element: <DeclarationRoute kind="query" /> },
              { path: `${DECLARATION_SEGMENTS.event}/:name`, element: <DeclarationRoute kind="event" /> },
              { path: `${DECLARATION_SEGMENTS.effect}/:name`, element: <DeclarationRoute kind="effect" /> },
              { path: EXECUTION_GRAPH_SEGMENT, element: <ExecutionGraphRoute /> },
              { path: DEPENDENCY_GRAPH_SEGMENT, element: <DependencyGraphRoute /> },
            ],
          },
          // The load belongs to the processes of the role, not to its code: it shows no manifest.
          { path: LOAD_SEGMENT, element: <RoleLoadRoute /> },
        ],
      },
      // Not under the role layout: the page of an instance has tabs of its own and no manifest switcher.
      {
        path: INSTANCE_PATH,
        element: <InstanceRoute />,
        children: [
          {
            element: <InstanceTabsLayout />,
            children: [
              { index: true, element: <InstanceLoadRoute /> },
              { path: OPERATIONS_SEGMENT, element: <InstanceOperationsRoute /> },
            ],
          },
          // Not under the tabs: the page of an operation is headed by the operation.
          { path: OPERATION_SEGMENT, element: <OperationRoute /> },
        ],
      },
      { path: "*", element: <NotFound /> },
    ],
  },
];
