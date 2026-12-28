# 测试指南

Keylo Console 是纯前端项目。默认单测、浏览器测试和端到端 mock 测试都不启动 Keylo、数据库或 Redis，也不访问外部服务。

## 本地验证

Node.js 24 LTS（24.11.0 或更高版本）和 pnpm 12.30.1 下，在仓库根目录运行：

```bash
pnpm install --frozen-lockfile
pnpm check:static
pnpm test
pnpm test:dev-config
pnpm build
```

`pnpm check:static` 运行类型检查、lint 和格式检查。`pnpm test` 运行管理端与共享契约的 Node 单测。

## 浏览器 mock 测试

首次运行前安装 Chromium：

```bash
pnpm --filter @likanug-console/admin exec playwright install --with-deps --no-shell chromium
```

Browser Mode 运行组件交互测试；Playwright `test:e2e` 使用路由 mock 与固定 Keylo OpenAPI，覆盖登录、组织范围和字典任务等浏览器流程：

```bash
pnpm test:browser
pnpm test:e2e
```

Playwright contract 项目从 `KEYLO_OPENAPI_FILE` 指定的文件读取配对规格。未设置时，测试可使用相邻的 Keylo checkout；CI 固定下载配对 commit 的 OpenAPI，并核对 SHA-256。

## 联调边界

这些命令不代表真实 Keylo 服务联调。真实服务集成测试可以另行安排；本地前端验收无需 PostgreSQL、Redis、容器或服务凭据。
