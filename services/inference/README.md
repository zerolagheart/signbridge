---
title: SignBridge Inference
emoji: 🤟
colorFrom: indigo
colorTo: blue
sdk: docker
app_port: 7860
pinned: false
---

# SignBridge inference service

FastAPI + PyTorch service that turns streamed MediaPipe landmarks into
confidence-scored ASL tokens. It never fabricates output: with no trained
checkpoint in `models/`, `/health` reports `loaded: false` and the WebSocket
only streams live status.

## Run locally

```bash
python -m venv .venv
.venv/Scripts/activate            # macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt   # serving only
pip install -r requirements-ml.txt  # + dataset tools and tests
uvicorn app.main:app --port 8000 --reload
python -m pytest -q
```

## Endpoints

| Method | Path | Purpose |
|---|---|---|
| GET | `/health` | Loaded models, vocabularies, validation accuracy, whether training is enabled |
| WS | `/ws/recognize` | Live recognition (protocol in `docs/ARCHITECTURE.md` §4.2) |
| POST | `/samples` | Store a recorded sample `{kind, label, frames}` (Studio) |
| GET | `/samples` | Sample counts per label |
| DELETE | `/samples/{kind}/{label}` | Delete a label's samples |
| POST | `/train` | Start a background training job `{kind, epochs?, arch?}` |
| GET | `/train` | Job progress / result |

Studio endpoints are disabled with `ENABLE_TRAINING=false` and can be protected
with `ADMIN_TOKEN` (sent as `Authorization: Bearer …`).

## Getting a model

```bash
# 1. Your own vocabulary: record in the web Studio, then train there or here
python -m ml.train --kind static
python -m ml.train --kind sequence --arch gru

# 2. Google ISLR (Kaggle "asl-signs", 250 signs in MediaPipe format)
python -m ml.import_gislr --root ~/data/asl-signs --signs 100 --per-sign 300
python -m ml.train --kind sequence --arch transformer --workers 4 --source gislr

# 3. Image / video folders (root/<label>/<file>) via OpenCV + MediaPipe Holistic
python -m ml.extract_landmarks --root ~/data/asl_alphabet --kind static --model holistic_landmarker.task
```

Checkpoints land in `models/<kind>/model.pt` with `meta.json` (labels,
architecture, validation accuracy, per-class accuracy). The running service
hot-reloads them.

## Deploy (Hugging Face Spaces)

1. Create a Space with the **Docker** SDK and push the contents of this folder
   (this README's front-matter configures port 7860).
2. Put trained checkpoints in `models/` before pushing — the image bakes them in.
3. Set Space variables: `ALLOWED_ORIGINS=https://your-app.vercel.app`,
   `ENABLE_TRAINING=false`.
4. Set `NEXT_PUBLIC_INFERENCE_URL=https://<user>-<space>.hf.space` on Vercel.

The same Dockerfile runs on Modal, Fly.io, Cloud Run or any container host.

## Configuration

| Variable | Default | Meaning |
|---|---|---|
| `ALLOWED_ORIGINS` | `http://localhost:3000` | Comma-separated origins for CORS and WebSocket origin checks (`*` allows all) |
| `ENABLE_TRAINING` | `true` (`false` in Docker) | Enables `/samples` and `/train` |
| `ADMIN_TOKEN` | – | Bearer token required for Studio endpoints |
| `DEFAULT_THRESHOLD` | `0.6` | Default acceptance probability |
| `PAUSE_MS` | `700` | Hands-down time that ends an utterance |
| `DEVICE` | `cpu` | Torch device |
