import type { ReactNode } from "react";

import { Preformatted } from "@/components/preformatted";
import { FunctionFacts } from "@/entities/manifest/components/function-facts";
import type { ArgumentTargets } from "@/entities/manifest/utils/argument-targets";
import type { Function as ManifestFunction } from "@/protocol.gen";

/** The function of a handler with its facts, then its docstring. */
export function FunctionDetails({
  fn,
  targets,
  children,
}: {
  fn: ManifestFunction;
  targets: ArgumentTargets;
  /** The facts after the function and its arguments. */
  children?: ReactNode;
}) {
  return (
    <>
      <dl className="flex flex-col gap-1">
        <FunctionFacts fn={fn} targets={targets} />
        {children}
      </dl>
      {fn.doc !== null && <Preformatted>{fn.doc}</Preformatted>}
    </>
  );
}
