import { generatePath } from "react-router";

export const ROLE_PATH = "/apps/:app/:version/:role";

/** The catalog of the role. The names go into the path encoded, so a version like `1.0+build/2` keeps one segment. */
export function rolePath(params: { app: string; version: string; role: string }): string {
  return generatePath(ROLE_PATH, params);
}
