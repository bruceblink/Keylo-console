# Keylo Console

<img src="docs/assets/brand/keylo-mark.png" alt="Keylo 标志" width="48" height="48">

[English](README.en.md)

Keylo Console 是 [Keylo](https://github.com/bruceblink/Keylo) 的现代化 Web 管理平台。提供统一管理界面、多语言和主题支持，直接连接 Keylo 的业务服务。两个项目独立维护、按版本配对交付。

已发布的 Console [v1.0.2](https://github.com/bruceblink/Keylo-console/releases/tag/v1.0.2) 配对 [Keylo v3.0.3](https://github.com/bruceblink/Keylo/releases/tag/v3.0.3)。版本变更见[更新记录](CHANGELOG.md)。

已发布的 Console [v1.0.3](https://github.com/bruceblink/Keylo-console/releases/tag/v1.0.3) 配对 [Keylo v3.0.4](https://github.com/bruceblink/Keylo/releases/tag/v3.0.4)，使用 OpenAPI `1.23.0`（149 个操作）。固定提交和摘要见[版本基线](docs/versions.md)。

当前 Console 候选版本为 `1.1.0-rc.1`，配对 Keylo 3.1。配对 OpenAPI 为 `1.25.0`（158 个操作），准确提交和摘要见[版本基线](docs/versions.md)。候选尚未创建标签或 Release。跨版本限制和发布顺序见[部署指南](docs/deployment.md#版本配对与发布顺序)。

## 功能特性

- 安装与会话管理、组织与成员、角色与权限、邀请和审计。
- 工作台、字典、参数、公告、文件、导入导出任务及审批。
- 平台身份源、证书、信任域、证书签发策略和工作负载身份目录及敏感状态操作。
- 组织公告归档审批、审计筛选和站内收件统计。
- 按当前组织及用户权限呈现界面和操作。
- 首次安装向导检查部署模式和公开地址，创建平台管理员，并支持绑定验证器。
- 个人账户支持按需绑定和停用 TOTP 验证器。

完整权限下，侧栏提供 15 个入口。工作台包含管理概览和消息中心。组织与权限包含组织应用、组织部门、组织成员和角色与权限。系统管理包含字典、文件、参数和公告。安全治理包含审批和审计日志。平台管理包含全局账号、证书与身份、平台身份源。部分入口提供按组织或平台范围划分的工作区页面。实际显示范围由部署模式和当前权限决定。

在角色与权限列表中，使用每行的“权限管理”查看权限，或用“编辑权限”修改可管理的组织角色。平台管理覆盖全局账号、身份源、证书及工作负载身份。证书与身份工作区还包含信任域和证书签发策略。敏感写操作按 Keylo 要求使用本人验证器完成二次验证。

在个人账户打开“管理验证器”，输入当前密码后扫描二维码或手动输入密钥，并在五分钟内验证。启停成功后，所有设备上的 Console 会话将退出。强制使用验证器的账号无法自行停用。

具体开发范围见 [Keylo 开发计划](https://github.com/bruceblink/Keylo/blob/main/docs/plans/01-keylo-development-plan.md)。Console 只包含浏览器前端，通过配对 OpenAPI 和同源代理直接访问 Keylo。

## 技术栈

- 前端：TypeScript、React、TanStack、Base UI。
- 工具链：Node.js、pnpm、Vite。
- 后端：Keylo（Rust、PostgreSQL）。

## 镜像部署

从 Keylo 2.x 等旧版本进入 3.0 须全新安装。已安装的 Keylo 3.0.2 升级至 3.0.3 时，按后端部署手册迁移原数据库，保留管理员和 TOTP。升级前备份数据库、密钥和配置，核验恢复能力。

从 [Console v1.0.1 发布页](https://github.com/bruceblink/Keylo-console/releases/tag/v1.0.1) 下载对应架构的 Docker 镜像和校验清单。核对摘要后使用 `docker load -i` 导入。
有 GHCR 访问权限时也可拉取 `ghcr.io/bruceblink/keylo-console:1.0.1`。生产部署使用镜像摘要。该镜像配对 Keylo v3.0.2。网络、同源代理和回退步骤见[部署指南](docs/deployment.md)。

Console [v1.0.2](https://github.com/bruceblink/Keylo-console/releases/tag/v1.0.2) 镜像配对 Keylo 3.0.3。可从对应 Release 下载镜像和校验清单，或使用 `ghcr.io/bruceblink/keylo-console:1.0.2`。

当前开发版本的安装向导使用 Keylo 入口提供的实际部署模式。多组织平台需要填写初始组织，其他模式无需组织。公开地址已由服务配置时，页面只读展示该地址。安装完成后使用平台管理员账号登录。

## 本机开发

使用 Node.js 24 LTS（24.11.0 或更高版本）和 pnpm 12.30.1。先按[本机开发指南](docs/local-development.md)启动独立 Keylo 服务：

```bash
pnpm install --frozen-lockfile
pnpm dev
```

访问 `http://localhost:5173`。使用 `pnpm build` 构建静态资源至 `apps/admin/dist`。部署时配置同一 HTTPS 来源，供浏览器访问 Console 和 Keylo API。

## 文档

[Keylo 开发计划](https://github.com/bruceblink/Keylo/blob/main/docs/plans/01-keylo-development-plan.md) · [品牌规范](docs/brand-spec.md) · [本机开发](docs/local-development.md) · [测试指南](docs/testing.md) · [配对 Keylo OpenAPI](https://github.com/bruceblink/Keylo/blob/2829cda12057eaf1c3a5f6d3f4ce4732afd89ef1/docs/design/keylo.openapi.json)

## 开源协议

[AGPL-3.0-only](LICENSE)。项目源自 [Verluma](https://github.com/zhe-qi/verluma)，保留上游 MIT 和[第三方声明](docs/third-party-notices.md)。网络部署须提供对应版本源码及许可入口。
