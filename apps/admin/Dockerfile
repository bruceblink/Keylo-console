# syntax=docker/dockerfile:1
# ==============================================================================
# Keylo Console 前端静态镜像（Nginx 托管 SPA，通过同源反向代理访问 Keylo API）
# 构建参数：
#   --build-arg VITE_API_BASE_URL=https://api.example.com（若通过同域 Nginx 反代 /api/* 则留空）
# ==============================================================================

FROM node:24-slim AS build-base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN npm install --global pnpm@12.30.1
WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY libs/contract/package.json libs/contract/
COPY apps/admin/package.json apps/admin/

RUN pnpm install --frozen-lockfile

COPY libs/contract libs/contract
COPY apps/admin apps/admin
COPY scripts/dev/keylo-proxy.ts scripts/dev/keylo-proxy.ts

FROM build-base AS builder
ARG VITE_API_BASE_URL=""
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL

RUN pnpm --filter @likanug-console/admin build

FROM nginx:1.27-alpine AS runtime
COPY LICENSE /usr/share/nginx/html/LICENSE.txt
COPY --chmod=a=rX docs/third-party-notices.md /usr/share/nginx/html/third-party-notices.txt
COPY scripts/docker/nginx/admin.conf /etc/nginx/conf.d/default.conf

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/ || exit 1

FROM runtime AS runner
COPY --from=builder /app/apps/admin/dist /usr/share/nginx/html
