# Keylo Console

<img src="docs/assets/brand/keylo-mark.png" alt="Keylo 标志" width="48" height="48">

[English](README.en.md)

Keylo Console 是 [Keylo](https://github.com/bruceblink/Keylo) 的现代化 Web 管理平台。提供统一管理界面、多语言和主题支持，直接连接 Keylo 的业务服务。两个项目独立维护、按版本配对交付。

已发布的 Console [v1.0.0](https://github.com/bruceblink/Keylo-console/releases/tag/v1.0.0) 配对 [Keylo v3.0.0](https://github.com/bruceblink/Keylo/releases/tag/v3.0.0)。当前 Console 1.0.1 候选配对 [Keylo 3.0.2 候选提交](https://github.com/bruceblink/Keylo/commit/c2bc43acaf8703ddc31741ae3b88b38fb5856b4e)。版本与接口摘要见[更新记录](CHANGELOG.md)。

当前开发分支的 Keylo 配对提交与接口摘要见[版本基线](docs/versions.md)。

## 功能特性

- 安装与会话管理、组织与成员、角色与权限、邀请和审计。
- 工作台、字典、参数、公告、文件、导入导出任务及审批。
- 平台身份源、证书、信任域、证书签发策略和工作负载身份目录及敏感状态操作。
- 组织公告归档审批、审计筛选和站内收件统计。
- 按当前组织及用户权限呈现界面和操作。
- 首次安装向导检查部署模式和公开地址，创建平台管理员，并支持绑定验证器。

具体开发范围见 [Keylo 开发计划](https://github.com/bruceblink/Keylo/blob/main/docs/plans/01-keylo-development-plan.md)。Console 只包含浏览器前端，通过配对 OpenAPI 和同源代理直接访问 Keylo。

## 技术栈

- 前端：TypeScript、React、TanStack、Base UI。
- 工具链：Node.js、pnpm、Vite。
- 后端：Keylo（Rust、PostgreSQL）。

## 镜像部署

配对的 Keylo 3.0 必须重新安装。不支持旧版 Keylo 的原地升级或数据库迁移；保留原版本备份仅用于独立恢复。

从 [Console v1.0.0 发布页](https://github.com/bruceblink/Keylo-console/releases/tag/v1.0.0) 下载对应架构的 Docker 镜像和校验清单。核对摘要后使用 `docker load -i` 导入。
有 GHCR 访问权限时也可拉取 `ghcr.io/bruceblink/keylo-console:1.0.0`。生产部署使用镜像摘要。网络、同源代理和回退步骤见[部署指南](docs/deployment.md)。

当前开发版本的安装向导使用 Keylo 入口提供的实际部署模式。多组织平台需要填写初始组织，其他模式无需组织。公开地址已由服务配置时，页面只读展示该地址。安装完成后使用平台管理员账号登录。

## 本机开发

使用 Node.js 24 LTS（24.11.0 或更高版本）和 pnpm 12.30.1。先按[本机开发指南](docs/local-development.md)启动独立 Keylo 服务：

```bash
pnpm install --frozen-lockfile
pnpm dev
```

访问 `http://localhost:5173`。使用 `pnpm build` 构建静态资源至 `apps/admin/dist`。镜像通过同一 HTTPS 来源提供 Console 和 Keylo API。

## 文档

[Keylo 开发计划](https://github.com/bruceblink/Keylo/blob/main/docs/plans/01-keylo-development-plan.md) · [品牌规范](docs/brand-spec.md) · [本机开发](docs/local-development.md) · [测试指南](docs/testing.md) · [配对 Keylo OpenAPI](https://github.com/bruceblink/Keylo/blob/8c338514b3dcc9610b880a0771b739005a4e694e/docs/design/keylo.openapi.json)

## 开源协议

[AGPL-3.0-only](LICENSE)。项目源自 [Verluma](https://github.com/zhe-qi/verluma)，保留上游 MIT 和[第三方声明](docs/third-party-notices.md)。网络部署须提供对应版本源码及许可入口。
