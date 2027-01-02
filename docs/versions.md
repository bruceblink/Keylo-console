# 前端工具与依赖版本

Keylo Console 1.1.0 与 Keylo 3.1.0 按 [K31-F1 联合设计冻结及 K31-F2 普通用户增补](acceptance/31-account-recovery.md)执行。设计编号不替代下方实际接口配对版本。

已发布的 Console [v1.0.1](https://github.com/bruceblink/Keylo-console/releases/tag/v1.0.1) 配对 [Keylo v3.0.2](https://github.com/bruceblink/Keylo/releases/tag/v3.0.2)。Console 标签指向 `31b2a48f83a7122324507398c3f18f79771c0572`，Keylo 标签指向 `5c36b463335ddfae6e634063758fe8eadbfed688`。

已发布的 Console [v1.0.2](https://github.com/bruceblink/Keylo-console/releases/tag/v1.0.2) 配对 [Keylo v3.0.3](https://github.com/bruceblink/Keylo/releases/tag/v3.0.3)。Console 标签指向 `58533116f31cb75820818dbf3f5208473d8993dd`，Keylo 标签指向 [`2829cda12057eaf1c3a5f6d3f4ce4732afd89ef1`](https://github.com/bruceblink/Keylo/commit/2829cda12057eaf1c3a5f6d3f4ce4732afd89ef1)。该镜像使用 OpenAPI `1.21.0`、142 个唯一操作，SHA-256 为 `4a84df7fc154d5fc393978b2a59bee154c6c9781961ee9ded84ed014a39c10c7`。

已发布的 Console [v1.0.3](https://github.com/bruceblink/Keylo-console/releases/tag/v1.0.3) 配对 [Keylo v3.0.4](https://github.com/bruceblink/Keylo/releases/tag/v3.0.4)。Console 标签指向 [`be47cd3240d8ba864c5760d97fd175bd18fddf1a`](https://github.com/bruceblink/Keylo-console/commit/be47cd3240d8ba864c5760d97fd175bd18fddf1a)，Keylo 标签指向 [`00c0b18a001eba122a2a7fbda83f61f82953b5be`](https://github.com/bruceblink/Keylo/commit/00c0b18a001eba122a2a7fbda83f61f82953b5be)。该配对使用 OpenAPI `1.23.0`、149 个唯一操作。

Console `1.1.0-rc.1` 候选配对 Keylo `3.1.0-rc.1` 的 [`4966a1dc7318a7eb5245e65fec4749e8f0e48a1b`](https://github.com/bruceblink/Keylo/commit/4966a1dc7318a7eb5245e65fec4749e8f0e48a1b)。配对使用 OpenAPI `1.26.0`、158 个唯一操作，SHA-256 为 `ec08d49a17a9c88dfba700d054a36d70dec4922ac5532da399001b6db7e04ab4`。来源为 `main`，发布标签为空。具体字段见[配对清单](../.github/keylo-openapi-pair.json)。候选尚未创建标签或 Release。兼容范围和发布顺序见[部署指南](deployment.md#版本配对与发布顺序)。

[配对清单](../.github/keylo-openapi-pair.json)统一记录来源、固定提交、文件摘要、版本和操作数。前端环境设置与镜像发布脚本均读取该清单。CI 按固定提交下载文件并校验，不从移动的主线地址下载。

新构建的镜像元数据使用 `schema_version=2`。开发配对的 `keylo.source_ref` 为 `main`，`keylo.release` 为 `null`。发布标签配对时，`source_ref` 和 `release` 使用同一个具体 Keylo 标签。元数据同时记录 `keylo.openapi_version`、`keylo.operation_count`、`keylo.openapi_source_commit` 和 `keylo.openapi_sha256`。历史镜像元数据保留原格式。

Node.js 使用 24 LTS（最低 24.11.0），pnpm 固定为 12.30.1。CI、开发容器和静态站点构建使用同一 Node 主版本。

## 当前版本线

| 工具 / 依赖                     | 版本线                                     | 用途                                |
| :------------------------------ | :----------------------------------------- | :---------------------------------- |
| TypeScript                      | `7.1.2`                                    | 管理台和共享前端类型的检查          |
| Vite Plus                       | `1.11.1`                                   | 开发、构建、Oxlint、Oxfmt 和 Vitest |
| Vitest / Browser Mode           | `5.1.2`                                    | Node 单测和 Chromium 组件测试       |
| Playwright                      | `1.66.1`                                   | 使用 mock 的端到端浏览器流程        |
| React / React Compiler          | `19.3.1` / `1.0.0`                         | 管理台界面和编译优化                |
| TanStack Router / Query / Table | workspace catalog 中的锁定版本             | 路由、服务状态和列表                |
| Paraglide JS                    | `3.5.1`                                    | 中文和英文界面文案                  |
| Keylo OpenAPI 配对规格          | `4966a1dc7318a7eb5245e65fec4749e8f0e48a1b` | 客户端、mock 与接口定义同步校验     |

当前配对 OpenAPI 文件的 SHA-256 为 `ec08d49a17a9c88dfba700d054a36d70dec4922ac5532da399001b6db7e04ab4`。

版本以 `pnpm-workspace.yaml` 和 `pnpm-lock.yaml` 为准。Keylo 是独立服务，本仓库不带服务端运行时、数据库或 Worker 依赖。
