# SignBridge — real-time ASL interpreter

Sign in front of your webcam; SignBridge recognises the signs, rebuilds a natural
sentence, translates it into your chosen language and speaks it. Hearing
participants reply by voice or text. Video never leaves the device.

```
webcam → MediaPipe Holistic (browser) → landmarks ──WebSocket──► PyTorch recogniser (FastAPI)
                                                                     │ tokens + confidence
             speech ◄── translation ◄── sentence (LLM / rules)   ◄──┘
```

**Honesty contract.** Nothing is guessed. One small model ships: A–Z
fingerspelling handshapes, trained on the MIT-licensed
[ASLNow! dataset](https://huggingface.co/datasets/sid220/asl-now-fingerspelling).
It scores 98.1% on held-out handshapes from the signers it learned from, so
expect less on new signers. No whole-sign model ships; until you train or import
one, the app says sign recognition is unavailable. Every recognised sign has a confidence score. Unclear signs trigger
a "please repeat" prompt instead of a guess. Validation accuracy is shown
exactly as measured. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Features

- Real-time on-device landmark detection (hands, upper body, lips/eyebrows) with skeleton overlay
- Two recognisers: a fingerspelling handshape classifier (letters/digits) and a Transformer/GRU sign-sequence model, with auto/spelling/signs modes
- Continuous signing: sliding-window voting, `_none` class for transitions, pause-based sentence segmentation
- Confidence meters, repeat prompts with candidate picks, per-sign correction and undo
- Gloss → natural sentence (ASL grammar aware; raised eyebrows as a question cue)
- Translation into 16 languages including Hindi, Marathi, Spanish and French, plus multilingual speech output with replay and copy
- Two-way: speech-to-text or typing for hearing participants
- Conversation history (local only) with search, export and delete
- Training Studio: record samples in the browser, train, hot-reload, see per-class accuracy
- Dataset tooling: Google ISLR importer, plus OpenCV + MediaPipe extraction for image and video datasets
- Accessible: keyboard navigation, skip link, screen-reader live regions, reduced motion, text plus colour for confidence

## Quick start

```bash
# 1. Inference service
cd services/inference
python -m venv .venv && .venv/Scripts/activate      # macOS/Linux: source .venv/bin/activate
pip install -r requirements-ml.txt
uvicorn app.main:app --port 8000

# 2. Web app (new terminal)
cd web
npm install
cp .env.example .env.local     # optionally add LLM_API_KEY + LLM_MODEL for grammar + translation
npm run dev                    # http://localhost:3000
```

Then open **Studio**. Record about 20 takes each of a few signs (plus some `_none`
idle takes) and press **Train**. Go back to **Interpret** and sign.

## Providers (all optional, all swappable)

| Capability | Default without keys | With configuration |
|---|---|---|
| Sentence reconstruction | rule-based composer | Language model via the Anthropic Messages API (`LLM_API_KEY` + `LLM_MODEL`, low effort, server-side refusal fallback enabled) |
| Translation | unavailable (English only) | Language model, Google Translate, LibreTranslate (self-hostable) or MyMemory |
| Speech output | browser voices | + Google Cloud TTS for languages without a local voice |
| Speech input | browser speech recognition | — |

## Repository layout

```
shared/landmark_spec.json   single source of truth for the landmark subset (sync: node scripts/sync-spec.mjs)
docs/ARCHITECTURE.md        system design, protocol, privacy model
web/                        Next.js app (Vercel)
services/inference/         FastAPI + PyTorch service (Hugging Face Spaces / Modal), ML tooling, tests
```

## Deploy

- **Web → Vercel:** import the repo, set the root directory to `web`, and add the env vars from `web/.env.example`.
- **Inference → any Docker host (Render, Hugging Face Spaces):** build from `services/inference`; see [services/inference/README.md](services/inference/README.md). Set `ALLOWED_ORIGINS` to the Vercel URL and `ENABLE_TRAINING=false`.

## Tests

```bash
cd services/inference && python -m pytest -q      # features, session state machine, training, API, GISLR import
cd web && npm run typecheck && npm run lint && npm test
```
