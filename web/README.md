# SignBridge — web app

Next.js 16 · TypeScript · Tailwind CSS v4 · shadcn/ui (Base UI) · Motion · MediaPipe Tasks Vision.

See the [repository README](../README.md) for the full picture and [docs/ARCHITECTURE.md](../docs/ARCHITECTURE.md) for the design.

```bash
npm install          # also copies the MediaPipe WASM runtime into public/mediapipe
cp .env.example .env.local
npm run dev          # http://localhost:3000
npm run typecheck && npm run lint && npm test
```

| Path | What lives there |
|---|---|
| `src/lib/vision` | MediaPipe engines (Holistic → Hands+Pose fallback), landmark packing, overlay drawing |
| `src/lib/recognition` | WebSocket client, protocol types, gloss buffer (fingerspelling merge, undo, corrections) |
| `src/lib/speech` | Text-to-speech (browser voices → `/api/tts` fallback) and speech-to-text |
| `src/lib/server` | Server-only providers: sentence composer (language model / rules), translation, cloud TTS |
| `src/app/api` | `compose`, `translate`, `tts`, `config` route handlers |
| `src/components` | Interpreter, Studio, History and shared UI |
