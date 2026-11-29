"use client";

import { useCallback, useEffect, useState } from "react";

import { service } from "@/lib/api";
import type { HealthResponse } from "@/lib/recognition/protocol";

/** Polls the inference service so the UI always states what recognition can actually do. */
export function useHealth(base?: string, intervalMs = 20_000) {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [reachable, setReachable] = useState<boolean | null>(null);

  const refresh = useCallback(async () => {
    try {
      setHealth(await service.health(base));
      setReachable(true);
    } catch {
      setReachable(false);
    }
  }, [base]);

  useEffect(() => {
    // initial fetch + periodic refresh; state is set from the async callback, not synchronously
    const first = setTimeout(refresh, 0);
    const id = setInterval(refresh, intervalMs);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [refresh, intervalMs]);

  return { health, reachable, refresh };
}
