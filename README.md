# Keylo Console

<img src="docs/assets/brand/keylo-mark.png" alt="Keylo 标志" width="48" height="48">

[English](README.en.md)

Keylo Console 是 [Keylo](https://github.com/bruceblink/Keylo) 的现代化 Web 管理平台。提供统一管理界面、多语言和主题支持，直接连接 Keylo 的业务服务。两个项目独立维护、按版本配对交付。

Console [v1.0.0](https://github.com/bruceblink/Keylo-console/releases/tag/v1.0.0) 配对 [Keylo v3.0.0](https://github.com/bruceblink/Keylo/releases/tag/v3.0.0)。版本与接口摘要见[更新记录](CHANGELOG.md)。

## 功能特性

- 安装与会话管理、组织与成员、角色与权限、邀请和审计。
- 工作台、字典、参数、公告、文件、导入导出任务及审批。
- 平台身份源、证书、信任域、证书签发策略和工作负载身份目录及敏感状态操作。
- 组织公告归档审批、审计筛选和站内收件统计。
- 按当前组织及用户权限呈现界面和操作。

具体开发范围见 [Keylo 开发计划](https://github.com/bruceblink/Keylo/blob/main/docs/plans/01-keylo-development-plan.md)。Console 只包含浏览器前端，通过配对 OpenAPI 和同源代理直接访问 Keylo。

## 技术栈

- 前端：TypeScript、React、TanStack、Base UI。
- 工具链：Node.js、pnpm、Vite。
- 后端：Keylo（Rust、PostgreSQL）。

## 部署方式

使用 Node.js 24 LTS（24.11.0 或更高版本）和 pnpm 12.30.1。先按[本机开发指南](docs/local-development.md)启动独立 Keylo 服务：

```bash
pnpm install --frozen-lockfile
pnpm dev
```

访问 `http://localhost:5173`。使用 `pnpm build` 构建静态资源至 `apps/admin/dist`。发布包下载、校验、同源部署和回退见[部署指南](docs/deployment.md)。只将 `dist/` 作为静态站点目录，使用同一 HTTPS 来源提供 Keylo API。

## 文档

[Keylo 开发计划](https://github.com/bruceblink/Keylo/blob/main/docs/plans/01-keylo-development-plan.md) · [品牌规范](docs/brand-spec.md) · [本机开发](docs/local-development.md) · [测试指南](docs/testing.md) · [配对 Keylo OpenAPI](https://github.com/bruceblink/Keylo/blob/fac6f29a9cb350f1ade98c185d0ee0f64e0f586c/docs/design/keylo.openapi.json)

## 开源协议

[AGPL-3.0-only](LICENSE)。项目源自 [Verluma](https://github.com/zhe-qi/verluma)，保留上游 MIT 和[第三方声明](docs/third-party-notices.md)。网络部署须提供对应版本源码及许可入口。
