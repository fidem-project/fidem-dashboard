import { formatCpu, formatRate } from "@/entities/metrics/format-load";
import { instanceTotals } from "@/entities/metrics/instance-load";
import { useInstanceMetrics } from "@/entities/metrics/metrics-context";
import { cn } from "@/lib/utils";

/**
 * The load of the instance over the last 10 seconds, without the window: the page shows no charts. Each figure takes a
 * column of its own width, so the figures of the instances line up and the busiest one stands out.
 */
export function InstanceLoadSummary({ instanceId }: { instanceId: string }) {
  const load = instanceTotals(useInstanceMetrics(instanceId, { window: false }).series);
  return (
    <span className="ms-auto flex gap-x-3 tabular-nums">
      {/* The spaces keep the figures apart for a screen reader: the gap of the flexbox only shows them apart. */}
      <Figure value={formatRate(load?.operationsPerSecond ?? null)} unit="ops/s" className="min-w-[13ch]" />{" "}
      <Figure value={formatRate(load?.errorsPerSecond ?? null)} unit="err/s" className="min-w-[11ch]" />{" "}
      <Figure value={formatCpu(load?.cpuPercent ?? null)} unit="CPU" className="min-w-[9ch]" />
    </span>
  );
}

/** The minimal width keeps the column when the figure is short, and lets a long one widen it instead of overflowing. */
function Figure({ value, unit, className }: { value: string; unit: string; className: string }) {
  return (
    <span className={cn("text-end", className)}>
      {value} <span className="text-muted-foreground">{unit}</span>
    </span>
  );
}
