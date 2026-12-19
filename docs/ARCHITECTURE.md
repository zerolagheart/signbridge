# SignBridge — System Architecture

SignBridge is a real-time ASL interpreter. A browser captures the signer, a Python
service recognises signs from body landmarks, and independent modules turn the
recognised glosses into a sentence, translate it, and speak it.

> **Honesty contract.** The service never fabricates a prediction. If no trained
> model is loaded, recognition is reported as unavailable and the UI says so.
> Every emitted token carries the model's probability; tokens below the
> confidence threshold are surfaced as "unclear — please repeat", not guessed.
> Recognition quality is bounded by the model you train (see *Models & data*).

## 1. High-level view

```
 ┌──────────────────────────── Browser (Next.js on Vercel) ────────────────────────────┐
 │                                                                                     │
 │  Webcam ──► MediaPipe Holistic (WASM/GPU, on-device)                                │
 │               │  raw video never leaves the device                                  │
 │               ▼                                                                     │
 │        Landmark subset (110 pts: 2×21 hands, 7 pose, 61 face) @ ~20 fps             │
 │               │                                                                     │
 │               │ WebSocket (JSON frames)                     ┌───────────────────┐   │
 │               └───────────────────────────────┐             │ Speech module     │   │
 │                                               │             │ • TTS  (Web Speech│   │
 │  Recognition client ◄── tokens / live / unclear             │   or /api/tts)    │   │
 │        │                                      │             │ • STT  (Web Speech│   │
 │        ▼                                      │             │   recognition)    │   │
 │  Gloss buffer ──► /api/compose ──► /api/translate ──► speak / copy / history        │
 │                   (NLP module)     (Translation module)                             │
 └───────────────────────────────────────────────┼─────────────────────────────────────┘
                                                 │
 ┌───────────────────── Inference service (FastAPI, HF Spaces / Modal) ─────────────────┐
 │  /ws/recognize ─► Session ─► feature extraction ─► StaticClassifier (letters/digits) │
 │                      │                           └► SequenceModel (Transformer/GRU)  │
 │                      └► segmentation + stability voting ─► token / unclear / pause   │
 │  /samples, /train  ─► sample store (.npz) ─► PyTorch training ─► hot-reload models   │
 │  /health           ─► which models are loaded, vocabularies, validation accuracy     │
 └──────────────────────────────────────────────────────────────────────────────────────┘
```

## 2. Module boundaries

The four capabilities are deliberately decoupled — each can be replaced or run
without the others.

| Module | Lives in | Input → Output | Swappable via |
|---|---|---|---|
| **Vision** | `web/src/lib/vision` | video frames → landmark frames | `LandmarkEngine` interface (Holistic, or Hand+Pose fallback) |
| **Recognition** | `services/inference/app` + `web/src/lib/recognition` | landmark frames → tokens with confidence | model checkpoints in `services/inference/models/` |
| **Language (NLP)** | `web/src/app/api/compose` + `web/src/lib/server/nlp` | glosses → natural sentence | `COMPOSE_PROVIDER` = `llm` \| `rules` |
| **Translation** | `web/src/app/api/translate` + `web/src/lib/server/translation` | sentence → target language | `TRANSLATION_PROVIDER` = `llm` \| `google` \| `libretranslate` \| `mymemory` |
| **Speech** | `web/src/lib/speech` (+ optional `/api/tts`) | text ↔ audio | browser voices, or Google Cloud TTS when a key is set |

The web app works without the inference service (speech-to-text, translation,
TTS and history keep working); the inference service works without the web app
(any WebSocket client that speaks the protocol below).

## 3. Privacy model

* **Video stays on the device.** MediaPipe runs in the browser. Only ~110
  numeric landmark coordinates per frame are sent to the inference service —
  no pixels, no face image. The face subset is lips + eyebrows + nose tip,
  enough for non-manual markers but not for identification-grade face geometry.
* The inference service keeps per-connection buffers in memory only and drops
  them on disconnect. Nothing is persisted unless the user explicitly records
  training samples in the Studio.
* Conversation history lives in `localStorage` on the user's device and can be
  exported or wiped from the History page.
* Third parties: the compose/translate providers receive the *text* only.
  Browser speech recognition may be processed by the browser vendor (e.g.
  Chrome sends audio to Google); the UI discloses this before first use.

## 4. Data flow in detail

### 4.1 Landmark frame (browser → service)

```json
{ "type": "frame", "t": 1712345678901,
  "lh":   [x,y,z, … 63] | null,   // subject's left hand, 21 points
  "rh":   [x,y,z, … 63] | null,   // subject's right hand
  "pose": [x,y,z, … 21] | null,   // nose, shoulders, elbows, wrists
  "face": [x,y,z, … 183] | null } // lips(40) + brows(20) + nose(1)
```

Coordinates are MediaPipe-normalised image coordinates, rounded to 4 decimals.
The subset is defined once in `shared/landmark_spec.json` and copied to both
sides with `node scripts/sync-spec.mjs`; a test fails if the copies drift.

### 4.2 WebSocket protocol (`/ws/recognize`)

Client → server: `config {mode: "auto"|"spelling"|"signs", threshold}`,
`frame {...}`, `reset`, `flush`.

Server → client:

| message | when | payload |
|---|---|---|
| `ready` | on connect | loaded models, vocabularies, spec version |
| `live` | ~6×/s | top-3 candidates, motion energy, hands visible |
| `token` | a sign/letter is accepted | `value`, `kind` (`sign`/`letter`), `confidence`, `alternatives`, `nonManual` |
| `unclear` | sustained signing without a confident result | top candidates → UI asks the user to repeat |
| `pause` | hands lowered ≥ `pause_ms` | end-of-utterance hint for the composer |
| `error` | protocol / model problems | message |

### 4.3 Recognition pipeline (per connection)

1. **Feature extraction** (`features.py`) — the same code is used for live
   inference, Studio samples and dataset import, so training and serving match.
   * *Sequence features* (348/frame): all 110 points' x,y normalised by
     per-sequence mean/std, plus each hand in its own wrist-centred,
     palm-scaled frame (x,y,z), plus hand-presence flags.
   * *Static features* (63): the active hand (the higher of the two) in a
     wrist-centred, scale-normalised frame, mirrored to a canonical right hand.
2. **Spelling path** — per-frame `StaticClassifier` (MLP) → exponential
   smoothing → a letter is accepted after it is the stable arg-max for
   `hold_frames` above threshold; the same letter repeats only after a release
   (handshape change, confidence dip or hand drop).
3. **Signs path** — sliding window over the active segment (window 32–48
   frames, stride 4) → `SequenceModel` (Transformer encoder, GRU optional) →
   a sign is accepted when it wins ≥ *m* of the last *k* windows with mean
   probability above threshold. A `_none` class (idle / transitions) is never
   emitted.
4. **Auto mode** — motion energy gates the two paths: still hand → spelling,
   moving hands → signs.
5. **Unclear handling** — if a segment ends, or ~2 s of activity passes,
   without an accepted token, an `unclear` event with the top candidates is sent.
6. **Non-manual markers (experimental)** — eyebrow height relative to a
   per-session baseline flags raised brows (yes/no-question marker), passed to
   the composer as a hint.

### 4.4 Sentence reconstruction

ASL grammar differs from English (topic-comment order, WH-words at the end,
dropped copulas, fingerspelled names). `/api/compose` receives the token list
(with fingerspelled runs already merged into words and non-manual hints) and
returns one natural sentence:

* `llm` provider — a language model is instructed to rewrite the glosses into
  fluent English **without adding information not present in the glosses**,
  and to return the literal gloss reading when unsure.
* `rules` provider (no key needed) — deterministic fallback: merges
  fingerspelling, maps `ME/IX-1 → I`, moves trailing WH-words to the front,
  applies question punctuation from WH-words or raised brows.

### 4.5 Translation & speech

`/api/translate` takes English text and a BCP-47 target and returns the
translation plus the provider used. TTS prefers a browser voice matching the
language; if none exists (common for Marathi) and `GOOGLE_TTS_API_KEY` is set,
`/api/tts` synthesises audio server-side. Audio is cached per message for replay.

## 5. Models & data

One small model is bundled: an A–Z fingerspelling handshape classifier
(`models/static/`) trained on the MIT-licensed
[ASLNow! dataset](https://huggingface.co/datasets/sid220/asl-now-fingerspelling)
(2,122 single-hand handshapes from several signers). Its 98.1% validation
accuracy is measured on held-out handshapes from those same signers, so expect
less on new signers, cameras and lighting. J and Z are signed with motion and a
still handshape only approximates them. No whole-sign (sequence) model is
bundled: a model that pretended to recognise ASL signs it was never trained on
would violate the honesty contract. Ways to train more:

0. **Single-hand landmark JSON** — `ml/import_hand_json.py` imports
   `root/<label>/<file>.json` files of 21 MediaPipe hand points (the bundled
   model's source). Each handshape is stored as a right hand plus its mirror,
   so the model works for either hand.

1. **Studio (built-in)** — record your own samples in the browser for letters,
   digits or words, then train from the UI. Small vocabularies (5–30 classes,
   ~20 samples each) train on CPU in under a minute and are hot-reloaded.
2. **Google Isolated Sign Language Recognition (Kaggle "asl-signs")** — 94k
   clips of 250 signs already in MediaPipe Holistic format.
   `ml/import_gislr.py` converts them to the service's sample format.
3. **Image/video datasets** — `ml/extract_landmarks.py` runs MediaPipe Holistic
   with OpenCV over folders of images (e.g. ASL alphabet sets) or videos
   (e.g. WLASL clips) laid out as `root/<label>/<file>`.

Training (`ml/train.py` or `POST /train`) uses a stratified split, augmentation
(mirroring with hand swap, rotation, scale, temporal jitter, frame dropout) and
writes `models/<kind>/model.pt` + `meta.json` with labels, architecture and
validation accuracy. `/health` exposes that metadata so the UI can show what
the active model is actually capable of.

## 6. Deployment

| Piece | Target | Notes |
|---|---|---|
| `web/` | Vercel | Root directory `web`. Env: `NEXT_PUBLIC_INFERENCE_URL`, optional `LLM_API_KEY` + `LLM_MODEL`, translation/TTS keys. |
| `services/inference/` | Hugging Face Spaces (Docker) or Modal | `Dockerfile` exposes port 7860. Set `ALLOWED_ORIGINS` to the Vercel URL. Set `ENABLE_TRAINING=false` on public deployments. |

## 7. Repository layout

```
signbridge/
├─ shared/landmark_spec.json        # single source of truth for the landmark subset
├─ scripts/sync-spec.mjs            # copies the spec into web + service
├─ docs/ARCHITECTURE.md
├─ web/                             # Next.js 16 · TypeScript · Tailwind v4 · shadcn/ui · Motion
│  └─ src/
│     ├─ app/                       # routes: / (interpreter), /studio, /history, /about
│     │  └─ api/{compose,translate,tts,config}/route.ts
│     ├─ components/                # UI (interpreter/, studio/, ui/ = shadcn)
│     ├─ hooks/                     # React bindings for the modules below
│     └─ lib/
│        ├─ vision/                 # MediaPipe engines, frame packing, overlay drawing
│        ├─ recognition/            # WebSocket client + protocol types + gloss buffer
│        ├─ speech/                 # TTS + STT
│        ├─ translation/ nlp/       # browser clients for the API routes
│        ├─ server/                 # server-only providers (nlp, translation, tts)
│        ├─ history/                # localStorage conversation store
│        └─ languages.ts            # supported output languages
└─ services/inference/              # Python 3.11+ · FastAPI · PyTorch · MediaPipe · OpenCV
   ├─ app/
   │  ├─ main.py                    # FastAPI app, REST + WebSocket routes
   │  ├─ config.py                  # env-driven settings
   │  ├─ spec.py  features.py       # landmark spec + feature extraction (train == serve)
   │  ├─ nets.py                    # StaticClassifier, SequenceTransformer, SequenceGRU
   │  ├─ registry.py                # checkpoint loading / hot reload
   │  ├─ session.py                 # per-connection recognition state machine
   │  ├─ samples.py  training.py    # sample store, training jobs
   ├─ ml/                           # offline: dataset import, landmark extraction, training CLI
   ├─ models/                       # trained checkpoints, baked into the Docker image
   ├─ data/                         # recorded samples (git-ignored)
   └─ tests/
```
