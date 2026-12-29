# syntax=docker/dockerfile:1
# ==============================================================================
# Keylo Console 前端静态镜像（Nginx 托管 SPA，通过同源反向代理访问 Keylo API）
# 浏览器使用同源 API。运行时可配置 KEYLO_API_ORIGIN，或由外层代理转发。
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
RUN KEYLO_BUILD_LICENSES=1 pnpm --filter @likanug-console/admin build \
    && mv /app/apps/admin/dist/.vite/license.md /app/DEPENDENCY-LICENSES.md

FROM nginx:1.31.9-alpine@sha256:fb4658584bd9a916ffb6f6e365f97c25cfdb2923801f551ea08356e695f14ff7 AS runtime
ARG CONSOLE_VERSION=development
ARG CONSOLE_REVISION=unknown
LABEL org.opencontainers.image.title="Keylo Console" \
      org.opencontainers.image.source="https://github.com/bruceblink/Keylo-console" \
      org.opencontainers.image.version="$CONSOLE_VERSION" \
      org.opencontainers.image.revision="$CONSOLE_REVISION"

# 删除基础镜像的默认页面和站点。运行时只使用 Console 的独立目录。
RUN rm -rf /usr/share/nginx/html /etc/nginx/conf.d
COPY --chmod=a=rX LICENSE /usr/share/doc/keylo-console/LICENSE
COPY --chmod=a=rX docs/third-party-notices.md /usr/share/doc/keylo-console/third-party-notices.md
COPY --chmod=a=rX scripts/docker/nginx/nginx.conf scripts/docker/nginx/admin.conf scripts/docker/nginx/validate-origin.sh /etc/nginx/keylo-console/
COPY --chmod=0555 scripts/docker/nginx/entrypoint.sh /usr/local/bin/keylo-console-entrypoint

USER nginx
RUN test -r /usr/share/doc/keylo-console/LICENSE \
    && test -r /usr/share/doc/keylo-console/third-party-notices.md \
    && test -r /etc/nginx/keylo-console/nginx.conf \
    && test -r /etc/nginx/keylo-console/admin.conf \
    && test -r /etc/nginx/keylo-console/validate-origin.sh \
    && test -r /usr/local/bin/keylo-console-entrypoint \
    && test -x /usr/local/bin/keylo-console-entrypoint

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/healthz || exit 1

ENTRYPOINT ["/usr/local/bin/keylo-console-entrypoint"]
CMD ["nginx", "-c", "/etc/nginx/keylo-console/nginx.conf", "-g", "daemon off;"]

# 发布构建仅复制已验证的静态文件，不运行前端编译。
FROM runtime AS release
COPY --chmod=a=rX dist/ /usr/share/keylo-console/dist/
COPY --chmod=a=rX DEPENDENCY-LICENSES.md /usr/share/doc/keylo-console/DEPENDENCY-LICENSES.md
RUN test -f /usr/share/keylo-console/dist/index.html \
    && test -r /usr/share/keylo-console/dist/index.html \
    && test ! -e /usr/share/keylo-console/dist/.vite/license.md \
    && test -s /usr/share/doc/keylo-console/DEPENDENCY-LICENSES.md \
    && test -r /usr/share/doc/keylo-console/DEPENDENCY-LICENSES.md

FROM runtime AS runner
COPY --from=builder --chmod=a=rX /app/apps/admin/dist /usr/share/keylo-console/dist
COPY --from=builder --chmod=a=rX /app/DEPENDENCY-LICENSES.md /usr/share/doc/keylo-console/DEPENDENCY-LICENSES.md
RUN test -r /usr/share/keylo-console/dist/index.html \
    && test -r /usr/share/doc/keylo-console/DEPENDENCY-LICENSES.md \
    && test ! -e /usr/share/keylo-console/dist/.vite/license.md
