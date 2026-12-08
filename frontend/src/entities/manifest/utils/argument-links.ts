import type { Link } from "@/components/graph/graph";
import type { Argument } from "@/protocol.gen";

/**
 * The links that pass the values of the arguments to the function that gets them, one for each node it gets values
 * from. The source names the node of the dependency of an argument, or nothing when the graph has none for it.
 */
export function argumentLinks(
  consumer: string,
  args: readonly Argument[],
  sourceOf: (dependency: string) => string | undefined,
): Link[] {
  const sources = new Set(args.map(({ dependency }) => sourceOf(dependency)));
  return [...sources].filter((source) => source !== undefined).map((source) => ({ source, target: consumer }));
}
