# 本机开发与 Keylo 配对

使用 Node.js 24 LTS（24.11.0 或更高版本）和 pnpm 12.30.1，在仓库根目录运行：

```bash
pnpm install --frozen-lockfile
pnpm dev
```

打开 http://localhost:5173。开发服务器提供 Console 静态页面，并把允许的 API 请求代理到独立 Keylo 服务。默认来源为 `http://127.0.0.1:2345`，可设置 `KEYLO_API_ORIGIN` 指向其他无路径、无凭据的 HTTP 或 HTTPS 来源。

Console 不启动或依赖自有后端、PostgreSQL 或 Worker。Keylo 服务及其基础设施按 [Keylo 部署手册](https://github.com/bruceblink/Keylo/blob/main/docs/operations/DEPLOYMENT.md)单独管理。开发联调使用[版本基线](versions.md)中固定的 Keylo 提交和 OpenAPI。已发布镜像只与其对应版本配对。首次访问通过 `/api/v1/bootstrap` 读取 Keylo 的安装状态。

OIDC 和账户恢复页面也由 5173 提供。代理转发 `/api/v1`、OIDC 和账户恢复协议路径；页面路由由 Console 处理。按[同源部署](deployment.md)配置公开 issuer、回调和邮件链接。

组织应用、部门、成员和角色入口位于 `/organization/` 下。平台账号、证书与身份源使用 `/platform/` 下的独立入口。字典、参数、公告和审计工作区可按权限切换组织或平台页面。切换组织后，页面重新从 Keylo 读取数据和权限。默认测试使用本地 mock，不连接真实服务。

在角色与权限列表中，通过每行的“权限管理”查看权限。具备所需权限时，可从该行的“编辑权限”打开编辑表单。敏感操作按提示使用本人验证器。真实服务验收的隔离条件和命令见[测试指南](testing.md)。
