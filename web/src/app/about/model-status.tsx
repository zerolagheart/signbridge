"use client";

import { ServiceBanner } from "@/components/service-banner";
import { useHealth } from "@/hooks/use-health";
import type { ModelInfo } from "@/lib/recognition/protocol";
import { useSettings } from "@/lib/settings";

function ModelCard({ title, info }: { title: string; info?: ModelInfo }) {
  return (
    <div className="felt rounded-[1.75rem] p-5">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-lg font-semibold tracking-tight">{title}</h3>
        <span className={info?.loaded ? "text-xs text-success" : "text-xs text-muted-foreground"}>{info?.loaded ? "Loaded" : "Not loaded"}</span>
      </div>
      {info?.loaded ? (
        <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
          <dt className="text-muted-foreground">Classes</dt>
          <dd>{info.labels?.length}</dd>
          <dt className="text-muted-foreground">Validation accuracy</dt>
          <dd>{info.val_accuracy != null ? `${Math.round(info.val_accuracy * 100)}%` : "not measured"}</dd>
          <dt className="text-muted-foreground">Architecture</dt>
          <dd>{info.arch}</dd>
          <dt className="text-muted-foreground">Training samples</dt>
          <dd>{info.num_samples}</dd>
          <dt className="text-muted-foreground">Source</dt>
          <dd>{info.source}</dd>
          <dt className="col-span-2 mt-2 text-muted-foreground">Vocabulary</dt>
          <dd className="col-span-2 text-xs leading-relaxed font-semibold tracking-wide">{info.labels?.join(" · ")}</dd>
        </dl>
      ) : (
        <p className="text-sm text-muted-foreground">{info?.error ?? "Train one in the Studio."}</p>
      )}
    </div>
  );
}

export function ModelStatus() {
  const settings = useSettings();
  const { health, reachable } = useHealth(settings.inferenceUrl || undefined);
  if (reachable === false) return <ServiceBanner health={null} reachable={false} />;
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <ModelCard title="Handshapes (fingerspelling)" info={health?.models.static} />
      <ModelCard title="Signs (sequences)" info={health?.models.sequence} />
    </div>
  );
}
