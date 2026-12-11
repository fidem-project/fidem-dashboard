import { generatePath } from "react-router";

export const ROLE_PATH = "/apps/:app/:version/:role";

/** The path segments of the declarations that have their own page under the role. */
export const DECLARATION_SEGMENTS = {
  command: "commands",
  query: "queries",
  event: "events",
  effect: "effects",
} as const;

export type PagedDeclaration = keyof typeof DECLARATION_SEGMENTS;

/** The path segment of the execution graph of the role. */
export const EXECUTION_GRAPH_SEGMENT = "graph";

/** The path segment of the DI graph of the role. */
export const DEPENDENCY_GRAPH_SEGMENT = "di";

/** The path segment of the load of the role. */
export const LOAD_SEGMENT = "load";

/** The page of an instance. Its ID, `hostname:pid`, keeps `:` in the path: a path segment may have it. */
export const INSTANCE_PATH = `${ROLE_PATH}/instances/:instance`;

/** The path segment of the operations of an instance. */
export const OPERATIONS_SEGMENT = "operations";

/** The path of an operation under the instance: its number. */
export const OPERATION_SEGMENT = `${OPERATIONS_SEGMENT}/:operation`;

/** The query parameter of the connection of the agent the number of an operation belongs to. */
export const CONNECTION_PARAM = "connection";

/** The query parameter that picks one of the manifests of a role. */
export const MANIFEST_PARAM = "manifest";

export interface RoleRef {
  readonly app: string;
  readonly version: string;
  readonly role: string;
}

/** The catalog of the role. The names go into the path encoded, so a version like `1.0+build/2` keeps one segment. */
export function rolePath(role: RoleRef): string {
  return generatePath(ROLE_PATH, { ...role });
}

/** The page of a command, a query, an event or an effect of the role. */
export function declarationPath(role: RoleRef, kind: PagedDeclaration, name: string): string {
  return generatePath(`${ROLE_PATH}/${DECLARATION_SEGMENTS[kind]}/:name`, { ...role, name });
}

export function executionGraphPath(role: RoleRef): string {
  return generatePath(`${ROLE_PATH}/${EXECUTION_GRAPH_SEGMENT}`, { ...role });
}

export function dependencyGraphPath(role: RoleRef): string {
  return generatePath(`${ROLE_PATH}/${DEPENDENCY_GRAPH_SEGMENT}`, { ...role });
}

export function loadPath(role: RoleRef): string {
  return generatePath(`${ROLE_PATH}/${LOAD_SEGMENT}`, { ...role });
}

export function instancePath(role: RoleRef, instance: string): string {
  return generatePath(INSTANCE_PATH, { ...role, instance });
}

/** The tab of the operations of an instance. */
export function instanceOperationsPath(role: RoleRef, instance: string): string {
  return generatePath(`${INSTANCE_PATH}/${OPERATIONS_SEGMENT}`, { ...role, instance });
}

/** The page of an operation of the connection of the instance. */
export function operationPath(role: RoleRef, instance: string, connectedAt: string, id: number): string {
  const path = generatePath(`${INSTANCE_PATH}/${OPERATION_SEGMENT}`, { ...role, instance, operation: id.toString() });
  return `${path}?${new URLSearchParams({ [CONNECTION_PARAM]: connectedAt }).toString()}`;
}

/** The query of a role page that picks the manifest. */
export function manifestSearch(hash: string): string {
  return `?${new URLSearchParams({ [MANIFEST_PARAM]: hash }).toString()}`;
}
