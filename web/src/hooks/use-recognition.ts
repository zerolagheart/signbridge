"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { RecognitionClient, type ConnectionState } from "@/lib/recognition/client";
import {
  type LiveMsg,
  type ModelsStatus,
  type RecognitionMode,
  type ServerMsg,
  type TokenMsg,
  type UnclearMsg,
  wsUrl,
} from "@/lib/recognition/protocol";
import type { WireFrame } from "@/lib/vision/types";

interface Options {
  enabled: boolean;
  baseUrl?: string;
  mode: RecognitionMode;
  threshold: number;
  pauseMs: number;
  onToken?: (t: TokenMsg) => void;
  onUnclear?: (u: UnclearMsg) => void;
  onPause?: () => void;
}

/** Connects the browser to the inference service; exposes live status and a frame sender. */
export function useRecognition(opts: Options) {
  const { enabled, baseUrl, mode, threshold, pauseMs } = opts;
  const [connection, setConnection] = useState<ConnectionState>("idle");
  const [detail, setDetail] = useState<string | undefined>();
  const [models, setModels] = useState<ModelsStatus | null>(null);
  const [live, setLive] = useState<LiveMsg | null>(null);
  const clientRef = useRef<RecognitionClient | null>(null);
  const handlers = useRef(opts);
  useEffect(() => {
    handlers.current = opts;
  });

  useEffect(() => {
    if (!enabled) return;
    const client = new RecognitionClient({
      url: baseUrl ? wsUrl(baseUrl.replace(/\/$/, "")) : undefined,
      onState: (s, d) => {
        setConnection(s);
        setDetail(d);
      },
      onMessage: (msg: ServerMsg) => {
        switch (msg.type) {
          case "ready":
            setModels(msg.models);
            break;
          case "live":
            setLive(msg);
            break;
          case "token":
            handlers.current.onToken?.(msg);
            break;
          case "unclear":
            handlers.current.onUnclear?.(msg);
            break;
          case "pause":
            handlers.current.onPause?.();
            break;
          case "error":
            console.warn("[recognition]", msg.message);
            break;
        }
      },
    });
    clientRef.current = client;
    client.connect();
    return () => {
      client.disconnect();
      clientRef.current = null;
      setConnection("idle");
      setLive(null);
    };
  }, [enabled, baseUrl]);

  useEffect(() => {
    clientRef.current?.configure(mode, threshold, pauseMs);
  }, [mode, threshold, pauseMs, connection]);

  const sendFrame = useCallback((f: WireFrame) => clientRef.current?.sendFrame(f) ?? false, []);
  const flush = useCallback(() => clientRef.current?.flush(), []);
  const reset = useCallback(() => clientRef.current?.reset(), []);

  return { connection, detail, models, live, sendFrame, flush, reset };
}
