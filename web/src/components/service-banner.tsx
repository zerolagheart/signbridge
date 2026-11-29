"use client";

import Link from "next/link";
import { BookOpenCheck, PlugZap, Sprout } from "lucide-react";

import { ScallopBadge } from "@/components/felt";
import type { HealthResponse } from "@/lib/recognition/protocol";
import { cn } from "@/lib/utils";

/** States plainly what the recognition backend can and cannot do right now. */
export function ServiceBanner({
  health,
  reachable,
  className,
}: {
  health: HealthResponse | null;
  reachable: boolean | null;
  className?: string;
}) {
  if (reachable === null) return null;

  if (!reachable) {
    return (
      <div role="status" className={cn("felt flex items-start gap-3 rounded-3xl p-3.5 pr-5 text-sm", className)}>
        <ScallopBadge fill="#f3c9bd" size={38}>
          <PlugZap className="size-4 text-destructive" aria-hidden="true" />
        </ScallopBadge>
        <div>
          <p className="font-semibold">The recognition service is offline</p>
          <p className="text-muted-foreground">
            Signing needs it. Voice and typed replies, translation, speech and history still work.{" "}
            <Link href="/about#run" className="font-medium text-primary underline">
              How to start it
            </Link>
          </p>
        </div>
      </div>
    );
  }

  const s = health?.models.static;
  const q = health?.models.sequence;
  if (!s?.loaded && !q?.loaded) {
    return (
      <div role="status" className={cn("felt flex items-start gap-3 rounded-3xl p-3.5 pr-5 text-sm", className)}>
        <ScallopBadge size={38}>
          <Sprout className="size-4 text-maroon" aria-hidden="true" />
        </ScallopBadge>
        <div>
          <p className="font-semibold">No signs learned yet</p>
          <p className="text-muted-foreground">
            SignBridge won’t guess. Teach it a few signs in the{" "}
            <Link href="/studio" className="font-medium text-primary underline">
              Studio
            </Link>{" "}
            or import a public dataset.
            {(s?.error || q?.error) && <span className="block text-destructive">Load error: {s?.error ?? q?.error}</span>}
          </p>
        </div>
      </div>
    );
  }

  const parts: string[] = [];
  if (s?.loaded) parts.push(`${s.labels?.length ?? 0} handshapes${s.val_accuracy != null ? ` (${Math.round(s.val_accuracy * 100)}% val.)` : ""}`);
  if (q?.loaded) parts.push(`${q.labels?.length ?? 0} signs${q.val_accuracy != null ? ` (${Math.round(q.val_accuracy * 100)}% val.)` : ""}`);
  return (
    <div role="status" className={cn("flex items-center gap-2 text-sm text-muted-foreground", className)}>
      <BookOpenCheck className="size-4 text-success" aria-hidden="true" />
      <span>
        Knows {parts.join(" and ")}. Signs outside this vocabulary can’t be recognised.
      </span>
    </div>
  );
}
