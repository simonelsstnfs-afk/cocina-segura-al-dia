# syntax=docker/dockerfile:1

FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .

ARG APP_VERSION=dev
ENV APP_VERSION=$APP_VERSION
ENV VITE_APP_VERSION=$APP_VERSION
ENV TZ="Atlantic/Canary"
RUN npm run build:vps

FROM node:22-alpine AS runner
WORKDIR /app

RUN apk add --no-cache tzdata

ARG APP_VERSION=dev
ENV APP_VERSION=$APP_VERSION
ENV NODE_ENV="production"
ENV HOST="0.0.0.0"
ENV PORT="3000"
ENV TZ="Atlantic/Canary"
ENV UPLOADS_DIR="/app/uploads"

RUN mkdir -p /app/uploads && chown -R node:node /app/uploads
COPY --from=builder --chown=node:node /app/.output ./.output
COPY --from=builder --chown=node:node /app/package.json ./package.json

USER node
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/health >/dev/null || exit 1

CMD ["node", ".output/server/index.mjs"]
