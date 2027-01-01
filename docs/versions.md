# 前端工具与依赖版本

已发布的 Console `1.0.0` 配对 Keylo `v3.0.0`。当前 Console `1.0.1` 候选配对 Keylo `3.0.2` 候选，OpenAPI 为 `1.19.0`，共 138 个操作。
镜像发布资产的 `image-metadata.json` 记录 Console 提交、镜像索引与平台摘要，以及 Keylo 配对信息。

Node.js 使用 24 LTS（最低 24.11.0），pnpm 固定为 12.30.1。CI、开发容器和静态站点构建使用同一 Node 主版本。

## 当前版本线

| 工具 / 依赖                     | 版本线                                     | 用途                                |
| :------------------------------ | :----------------------------------------- | :---------------------------------- |
| TypeScript                      | `7.1.2`                                    | 管理台和共享前端契约的类型检查      |
| Vite Plus                       | `1.11.1`                                   | 开发、构建、Oxlint、Oxfmt 和 Vitest |
| Vitest / Browser Mode           | `5.1.2`                                    | Node 单测和 Chromium 组件测试       |
| Playwright                      | `1.66.1`                                   | 使用 mock 的端到端浏览器流程        |
| React / React Compiler          | `19.3.1` / `1.0.0`                         | 管理台界面和编译优化                |
| TanStack Router / Query / Table | workspace catalog 中的锁定版本             | 路由、服务状态和列表                |
| Paraglide JS                    | `3.5.1`                                    | 中文和英文界面文案                  |
| Keylo OpenAPI 配对规格          | `f35a058de7c55fa2e4c27b6c89184ea9386220ea` | 客户端、mock 与接口定义同步校验     |

配对 OpenAPI 文件的 SHA-256 为 `96177d31731eb4f3fb3d4a400f05f4a5bd0b8a01350b39630934599e80134c98`。

版本以 `pnpm-workspace.yaml` 和 `pnpm-lock.yaml` 为准。Keylo 是独立服务，本仓库不带服务端运行时、数据库或 Worker 依赖。
