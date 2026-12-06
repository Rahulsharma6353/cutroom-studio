# Cutroom render server (Railway, Render, Fly, any Docker host).
# Build from the repo root:  docker build -f backend/Dockerfile .
FROM node:22-bookworm-slim

# FFmpeg for probing/proxies/encodes, Python for faces, calm maps, local Whisper and the Premiere
# packager, zip for packages, and the shared libraries Remotion's headless Chrome needs.
RUN apt-get update && apt-get install -y --no-install-recommends \
      ffmpeg python3 python3-pip zip curl bzip2 ca-certificates \
      libnss3 libdbus-1-3 libatk1.0-0 libatk-bridge2.0-0 libcups2 libdrm2 libgbm1 libasound2 \
      libxcomposite1 libxdamage1 libxfixes3 libxrandr2 libxkbcommon0 libpango-1.0-0 libcairo2 \
      fonts-noto-core fonts-noto-color-emoji \
    && rm -rf /var/lib/apt/lists/*
RUN pip3 install --no-cache-dir --break-system-packages sherpa-onnx numpy opencv-python-headless pillow
# Sound engines: earshot makes sound effects from words, librosa finds the beat in music. git is only needed to fetch earshot.
RUN apt-get update && apt-get install -y --no-install-recommends git && rm -rf /var/lib/apt/lists/* \
    && pip3 install --no-cache-dir --break-system-packages librosa "git+https://github.com/Leonxlnx/earshot.git"

WORKDIR /app
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY backend/package.json backend/
COPY frontend/package.json frontend/
COPY admin/package.json admin/
RUN npm ci --workspace backend --workspace shared --workspace admin --include-workspace-root --no-audit --no-fund

COPY shared shared
COPY backend backend
# The admin site (service keys), built to one file and served at /admin.
COPY admin admin
RUN npm run build -w admin

WORKDIR /app/backend
# Remotion's own headless Chrome, baked into the image so the first render doesn't download it.
RUN node --input-type=module -e "import { ensureBrowser } from '@remotion/renderer'; await ensureBrowser();"
# The browser HyperFrames renders motion graphics with, baked in for the same reason.
RUN DO_NOT_TRACK=1 npx hyperframes browser ensure

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=4000 \
    STORAGE_DIR=/data/storage \
    WHISPER_DIR=/data/models/sherpa-onnx-whisper-turbo \
    RENDER_CONCURRENCY=2
EXPOSE 4000
CMD ["bash", "scripts/start.sh"]
