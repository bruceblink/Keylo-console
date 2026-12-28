# syntax=docker/dockerfile:1
# ==============================================================================
# LikanugConsole Admin 前端静态独立部署镜像（Nginx 托管 SPA，与 API 容器解耦独立扩缩容）
# 构建参数：
#   --build-arg VITE_API_BASE_URL=https://api.example.com（若通过同域 Nginx 反代 /api/* 则留空）
# ==============================================================================

FROM node:26-slim AS build-base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN npm install --global pnpm@12.30.1
WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY libs/contract/package.json libs/contract/
COPY libs/excelize/package.json libs/excelize/
COPY libs/csv/package.json libs/csv/
COPY libs/typst/package.json libs/typst/
COPY libs/authz/package.json libs/authz/
COPY libs/db/package.json libs/db/
COPY libs/db-comments/package.json libs/db-comments/
COPY libs/registry-plugin/package.json libs/registry-plugin/
COPY libs/runtime/package.json libs/runtime/
COPY apps/api/package.json apps/api/
COPY apps/admin/package.json apps/admin/

RUN pnpm install --frozen-lockfile

COPY libs/contract libs/contract
COPY apps/admin apps/admin
COPY scripts/dev/api-endpoint.ts scripts/dev/api-endpoint.ts
COPY scripts/dev/keylo-proxy.ts scripts/dev/keylo-proxy.ts

FROM build-base AS builder
ARG VITE_API_BASE_URL=""
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL

RUN pnpm --filter @likanug-console/admin build

# 独立的旧 TypeScript API 真实浏览器验收镜像，不用于产品交付。
FROM build-base AS reference-ci-builder
COPY scripts/dev/reference-ci-entry.mjs scripts/dev/reference-ci-entry.mjs
ENV VITE_API_BASE_URL=""
RUN node scripts/dev/reference-ci-entry.mjs apps/admin/index.html
RUN pnpm --filter @likanug-console/admin build

FROM nginx:1.27-alpine AS runtime
COPY LICENSE /usr/share/nginx/html/LICENSE.txt
COPY --chmod=a=rX libs/excelize/LICENSES.md /usr/share/nginx/html/libs/excelize/LICENSES.md
COPY --chmod=a=rX libs/csv/LICENSES.md /usr/share/nginx/html/libs/csv/LICENSES.md
COPY --chmod=a=rX libs/typst/LICENSES.md /usr/share/nginx/html/libs/typst/LICENSES.md
COPY --chmod=a=rX docs/third-party-notices.md /usr/share/nginx/html/third-party-notices.txt
COPY scripts/docker/nginx/admin.conf /etc/nginx/conf.d/default.conf

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/ || exit 1

FROM runtime AS reference-ci
LABEL io.keylo.console.reference-ci="true"
COPY --from=reference-ci-builder /app/apps/admin/dist /usr/share/nginx/html

# 默认构建始终使用 Keylo 产品入口。
FROM runtime AS runner
COPY --from=builder /app/apps/admin/dist /usr/share/nginx/html
