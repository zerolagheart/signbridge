"use client";

import type { WireFrame } from "../vision/types";
import { type RecognitionMode, type ServerMsg, wsUrl } from "./protocol";

export type ConnectionState = "idle" | "connecting" | "open" | "closed" | "error";

interface Options {
  url?: string;
  onMessage: (msg: ServerMsg) => void;
  onState: (state: ConnectionState, detail?: string) => void;
}

/** WebSocket client with reconnect + backpressure. Frames are dropped, never queued, when the link is slow. */
export class RecognitionClient {
  private ws: WebSocket | null = null;
  private retry = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private wanted = false;
  private config: { mode: RecognitionMode; threshold: number; pauseMs: number } | null = null;
  private readonly url: string;

  constructor(private readonly opts: Options) {
    this.url = opts.url ?? wsUrl();
  }

  connect() {
    this.wanted = true;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) return;
    this.opts.onState("connecting");
    let ws: WebSocket;
    try {
      ws = new WebSocket(this.url);
    } catch (err) {
      this.opts.onState("error", String(err));
      return;
    }
    this.ws = ws;
    ws.onopen = () => {
      this.retry = 0;
      this.opts.onState("open");
      if (this.config) this.send({ type: "config", ...this.config });
    };
    ws.onmessage = (ev) => {
      try {
        this.opts.onMessage(JSON.parse(ev.data as string) as ServerMsg);
      } catch {
        /* ignore malformed */
      }
    };
    ws.onerror = () => this.opts.onState("error", "Cannot reach the recognition service");
    ws.onclose = () => {
      this.ws = null;
      if (!this.wanted) {
        this.opts.onState("closed");
        return;
      }
      this.opts.onState("error", "Recognition service disconnected — retrying");
      const delay = Math.min(10_000, 500 * 2 ** this.retry++);
      this.timer = setTimeout(() => this.connect(), delay);
    };
  }

  disconnect() {
    this.wanted = false;
    if (this.timer) clearTimeout(this.timer);
    this.ws?.close();
    this.ws = null;
  }

  get isOpen() {
    return this.ws?.readyState === WebSocket.OPEN;
  }

  configure(mode: RecognitionMode, threshold: number, pauseMs: number) {
    this.config = { mode, threshold, pauseMs };
    this.send({ type: "config", ...this.config });
  }

  sendFrame(frame: WireFrame): boolean {
    // ~64 KB of unsent data means the uplink is behind; drop instead of building latency
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || this.ws.bufferedAmount > 64_000) return false;
    this.ws.send(JSON.stringify(frame));
    return true;
  }

  flush() {
    this.send({ type: "flush" });
  }

  reset() {
    this.send({ type: "reset" });
  }

  private send(msg: object) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
  }
}
