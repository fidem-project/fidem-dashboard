import { ArrowRight } from "lucide-react";

import type { GraphNode } from "@/components/graph/graph";
import { NodeCard } from "@/components/graph/node-card";
import { HeadedSection } from "@/components/headed-section";

/**
 * The section of what runs for a message or an effect, in order, left to right. A row that does not fit wraps as text
 * does, each arrow with the step after it.
 */
export function RunOrder({ label, steps }: { label: string; steps: readonly GraphNode[] }) {
  return (
    <HeadedSection title="Run order">
      {/* Safari drops the semantics of a list laid out as flex, so the role brings them back. */}
      <ol role="list" aria-label={`Run order of ${label}`} className="flex flex-wrap items-center gap-y-3">
        {steps.map((step, index) => (
          <li key={step.id} className="flex max-w-full min-w-0 items-center">
            {index > 0 && <ArrowRight aria-hidden className="text-muted-foreground mx-2 size-4 shrink-0" />}
            <NodeCard node={step} className="min-w-0" />
          </li>
        ))}
      </ol>
    </HeadedSection>
  );
}
