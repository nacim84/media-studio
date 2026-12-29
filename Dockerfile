# syntax=docker/dockerfile:1

# OpenTV is a source-based Node service. Keep the web build and the server
# runtime in the same image so Dokploy can deploy one Compose service.
FROM node:24-bookworm-slim AS build

WORKDIR /app

# FFmpeg/FFprobe are required by the server and yt-dlp is prepared during npm ci.
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates ffmpeg \
  && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
RUN npm ci --include=optional --no-audit --no-fund

COPY . .
RUN npm run build
RUN npm prune --omit=dev

FROM node:24-bookworm-slim AS runtime

ENV NODE_ENV=production \
    HOME=/data/runtime \
    OPENTV_HOME=/data/runtime/.opentv \
    CODEX_HOME=/data/runtime/.codex \
    OPENTV_PROJECTS_DIR=/data/projects \
    OPENTV_CONFIG_PATH=/data/config/config.json \
    OPENTV_HOST=0.0.0.0 \
    FFMPEG_PATH=/usr/bin/ffmpeg \
    FFPROBE_PATH=/usr/bin/ffprobe \
    PATH=/app/node_modules/.bin:$PATH

WORKDIR /app

RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates ffmpeg curl fonts-dejavu-core \
  && rm -rf /var/lib/apt/lists/* \
  && npm install --global --no-audit --no-fund @openai/codex@0.179.0 \
  && useradd --system --uid 10001 --create-home --home-dir /data/runtime opentv \
  && mkdir -p /data/config /data/projects /data/runtime/.codex /data/astra-scene-queue \
  && touch /data/astra-scene-queue/.volume-init \
  && chown -R opentv:opentv /data \
  && chmod 0700 /data/astra-scene-queue

COPY --from=build --chown=opentv:opentv /app /app

VOLUME ["/data/config", "/data/projects", "/data/runtime"]
EXPOSE 41730

HEALTHCHECK --interval=30s --timeout=10s --start-period=30s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:41730/api/health?media=0').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

USER opentv
CMD ["node", "--experimental-strip-types", "server/index.ts"]
