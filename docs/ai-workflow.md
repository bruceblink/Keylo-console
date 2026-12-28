# 前端开发流程

## 接口变更

1. 先核对配对 Keylo OpenAPI、页面入口和现有 `apps/admin/src/keylo/client.ts` 操作。
2. 在统一客户端中实现路径、参数、请求头、响应校验和错误映射。页面只调用客户端方法。
3. 为成功、拒绝和边界输入补客户端 mock 单测；交互流程补 Browser Mode 或 Playwright mock 用例。
4. 本地前端验收不启动真实 Keylo 服务。真实联调另行安排，并单独记录服务版本和数据隔离条件。

## 常用检查

```bash
pnpm check:static
pnpm test
pnpm test:browser
pnpm test:e2e
pnpm build
```

只改代理规则时运行 `pnpm test:dev-config`。浏览器测试首次运行前安装 Chromium，见[测试指南](testing.md)。

## 代码边界

- 前端契约以 Keylo OpenAPI 为准，不在 Console 内维护服务端路由或数据库模型。
- 权限检查由 Keylo 负责；前端状态只控制可见性和交互反馈。
- 不引入 Redis、PostgreSQL、Worker 或服务器端依赖来完成前端验收。
- 变更 Node、pnpm、依赖版本或 CI 时，同步更新版本文档和静态构建检查。
