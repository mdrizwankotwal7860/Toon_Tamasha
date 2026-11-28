FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    TOON_TAMASHA_PRODUCTION=1 \
    PIP_NO_CACHE_DIR=1

# System packages for OpenCV headless, FFmpeg MP4 export, and offline Hindi/English Linux TTS (espeak-ng)
RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    espeak-ng \
    libgl1 \
    libglib2.0-0 \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY backend/requirements.txt /app/backend/requirements.txt
RUN pip install --upgrade pip && pip install -r /app/backend/requirements.txt

COPY backend /app/backend
COPY gunicorn.conf.py /app/gunicorn.conf.py
COPY frontend/assets/audio/songs/lyrics.json /app/frontend/assets/audio/songs/lyrics.json
COPY frontend/assets/audio/songs/backing /app/frontend/assets/audio/songs/backing
COPY frontend/assets/audio/songs/ai_synth /app/frontend/assets/audio/songs/ai_synth
COPY frontend/assets/audio/songs/guides /app/frontend/assets/audio/songs/guides
COPY frontend/assets/audio/dance /app/frontend/assets/audio/dance
COPY frontend/assets/audio/sfx /app/frontend/assets/audio/sfx

RUN mkdir -p /var/data/toon_tamasha

EXPOSE 5000

CMD ["gunicorn", "--config", "gunicorn.conf.py", "backend.app:app"]
