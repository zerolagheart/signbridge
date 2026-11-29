import { cn } from "@/lib/utils";

export function confidenceTone(c: number, threshold = 0.6) {
  if (c >= Math.max(threshold, 0.8)) return "high" as const;
  if (c >= threshold) return "medium" as const;
  return "low" as const;
}

const TONE = {
  high: { bar: "bg-success", dot: "bg-success", text: "text-success", label: "high confidence", short: "sure" },
  medium: { bar: "bg-peach", dot: "bg-peach", text: "text-warning", label: "medium confidence", short: "fairly sure" },
  low: { bar: "bg-destructive", dot: "bg-destructive", text: "text-destructive", label: "low confidence", short: "unsure" },
};

export function toneClasses(c: number, threshold?: number) {
  return TONE[confidenceTone(c, threshold)];
}

/** A rounded felt "yarn" bar with a stitch marking the threshold. */
export function ConfidenceBar({ value, threshold, className }: { value: number; threshold?: number; className?: string }) {
  const t = toneClasses(value, threshold);
  return (
    <div
      role="meter"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(value * 100)}
      aria-label={`Confidence ${Math.round(value * 100)} percent, ${t.label}`}
      className={cn("relative h-2.5 w-full overflow-hidden rounded-full bg-muted shadow-[inset_0_1px_2px_rgb(57_37_33/0.14)]", className)}
    >
      <div
        className={cn("absolute inset-y-0 left-0 rounded-full transition-[width] duration-300 ease-[var(--ease-out)]", t.bar)}
        style={{ width: `${Math.max(4, Math.round(value * 100))}%` }}
      />
      {threshold !== undefined && (
        <div className="absolute inset-y-[-2px] w-0 border-l-[1.5px] border-dashed border-cocoa/50" style={{ left: `${threshold * 100}%` }} aria-hidden="true" />
      )}
    </div>
  );
}

export function Percent({ value, className }: { value: number; className?: string }) {
  return <span className={cn("tabular text-xs font-semibold", className)}>{Math.round(value * 100)}%</span>;
}
