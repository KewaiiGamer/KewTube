# syntax=docker/dockerfile:1

FROM node:22-bookworm-slim AS base
WORKDIR /app

FROM base AS deps
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# Keep the public copy step valid for projects that do not have public assets.
RUN mkdir -p public && npm run build

FROM base AS runner
ENV NODE_ENV=production \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    NEXT_TELEMETRY_DISABLED=1 \
    MEDIA_DOWNLOAD_DIR=/data/media \
    TMPDIR=/data/tmp

# yt-dlp downloads media and FFmpeg is used when formats need to be merged or
# converted. Python and pip are installed explicitly in the runtime image.
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
       ca-certificates ffmpeg python3 python3-pip \
    && python3 -m pip install --no-cache-dir --break-system-packages yt-dlp \
    && rm -rf /var/lib/apt/lists/* \
    && mkdir -p /data/tmp /data/media \
    && chown -R node:node /data

# Next.js standalone output contains the production server and its traced
# dependencies. Static assets and public files are copied separately.
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
COPY --from=builder /app/public ./public
RUN mkdir -p .next/cache && chown -R node:node /app/.next /data

USER node
EXPOSE 3000
CMD ["node", "server.js"]
