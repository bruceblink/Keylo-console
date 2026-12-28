# Keylo Console 开发约定

本仓库只维护 Keylo Console 的 React 前端。页面通过同源代理直接调用独立的 Keylo Rust API；仓库不提供自己的后端 API、数据库、Worker 或 Redis 服务。工具版本见[版本基线](docs/versions.md)。

## 工程约定

- 使用 Node.js 24 LTS（24.11.0 或更高版本）和 pnpm 12.30.1。
- 保持最小 Diff，优先复用相邻实现。同类用例达到三处再提炼。
- 标识符、路径、环境变量和提交前缀用英文。注释、文档、错误提示和默认文案用简体中文。
- React 页面只通过 `apps/admin/src/keylo/client.ts` 的统一客户端访问 Keylo `/api/v1`。页面和组件禁止手写 `fetch`；预签名对象上传按既有实现直传。
- 以配对 Keylo OpenAPI 为接口事实来源。更新客户端时同步更新 mock 单测、浏览器用例和配对规格校验。
- 前端权限只决定界面呈现，Keylo 必须对每次请求重新验证主体、组织和权限。禁止在浏览器保存共享高权限令牌。
- 不把 Keylo 的数据库或内部服务接入 Console。Console 构建、单测和浏览器 mock 验收不启动 PostgreSQL、Redis 或 Keylo 服务。
- 遵循 `apps/admin/AGENTS.md` 的 React、可访问性、主题和国际化约定。
- TypeScript 改动运行对应的 admin 类型检查、lint、格式检查和 mock 测试。浏览器交互改动补跑对应 Browser Mode 或 Playwright mock 用例。
- 符号引用和重命名用本地 TypeScript MCP，批量语法迁移用 `pnpm run codemod`。

## 交付约定

- Keylo 与 Console 独立维护版本。Console 记录配对 Keylo commit 和 OpenAPI SHA-256。
- 完成接口和 mock 验收后，集成测试可单独安排；不得用未执行的真实服务联调代替 mock 结果。
- 不擅自发布、部署或扩大权限。不提交真实账户、Token、SSH 私钥或数据库密码。
- 项目使用 AGPL-3.0-only。上游 MIT 与第三方声明必须保留。
