# SignBridge inference service — Hugging Face Spaces (Docker SDK) / any container host.
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1

# Spaces run as uid 1000
RUN useradd -m -u 1000 app
WORKDIR /home/app/service

COPY requirements.txt .
RUN pip install --extra-index-url https://download.pytorch.org/whl/cpu -r requirements.txt

COPY --chown=app:app app ./app
# Bake trained checkpoints into the image (empty directory is fine: the service reports "no model").
COPY --chown=app:app models ./models

USER app
ENV PORT=7860 ENABLE_TRAINING=false
EXPOSE 7860
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT} --proxy-headers --ws-max-size 1048576"]
