# syntax=docker/dockerfile:1.7

FROM node:26-alpine AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN npm install -g pnpm@12.18.0
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/package.json
COPY apps/frontend/package.json apps/frontend/package.json
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm install --frozen-lockfile --filter @raiz-viva/frontend...

FROM deps AS builder
COPY packages/shared packages/shared
COPY apps/frontend apps/frontend

ARG VITE_API_BASE_URL=/api/v1
ARG VITE_PAYMENT_GATEWAY_URL=
ARG VITE_PAYMENT_PUBLIC_KEY=
ARG VITE_PAYMENT_ENV=sandbox
ARG VITE_FARO_COLLECTOR_URL=

ENV VITE_API_BASE_URL=$VITE_API_BASE_URL
ENV VITE_PAYMENT_GATEWAY_URL=$VITE_PAYMENT_GATEWAY_URL
ENV VITE_PAYMENT_PUBLIC_KEY=$VITE_PAYMENT_PUBLIC_KEY
ENV VITE_PAYMENT_ENV=$VITE_PAYMENT_ENV
ENV VITE_FARO_COLLECTOR_URL=$VITE_FARO_COLLECTOR_URL

RUN pnpm --filter @raiz-viva/shared build
RUN pnpm --filter @raiz-viva/frontend build

FROM nginxinc/nginx-unprivileged:1.31-alpine3.24 AS runner
ARG APP_VERSION=dev
LABEL org.opencontainers.image.revision="$APP_VERSION"
USER root
RUN apk upgrade --no-cache
USER 101
COPY --chown=nginx:nginx apps/frontend/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder --chown=nginx:nginx /app/apps/frontend/dist /usr/share/nginx/html

EXPOSE 8080

HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8080/healthz >/dev/null 2>&1 || exit 1
