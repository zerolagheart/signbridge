"use client";

import { useEffect, useState } from "react";

import { type AppConfig, fetchAppConfig } from "@/lib/api";

export function useAppConfig() {
  const [config, setConfig] = useState<AppConfig | null>(null);
  useEffect(() => {
    let alive = true;
    fetchAppConfig()
      .then((c) => alive && setConfig(c))
      .catch(() => alive && setConfig({ compose: "rules", translation: "none", serverTts: false }));
    return () => {
      alive = false;
    };
  }, []);
  return config;
}
