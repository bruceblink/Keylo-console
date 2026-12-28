# 术语

- **Keylo API**：独立 Keylo 服务提供的 Rust HTTP API。Console 通过同源代理访问它。
- **统一客户端**：`apps/admin/src/keylo/client.ts` 中的 `KeyloClient`，负责路径、请求参数、ETag、错误映射和响应校验。
- **配对规格**：交付时固定的 Keylo OpenAPI commit 和 SHA-256。客户端 mock 与 contract 测试按该规格核对。
- **同源代理**：开发或部署入口按约定转发 Keylo API 协议路径，同时由 Console 提供页面。
- **mock 验收**：测试用本地固定响应模拟 Keylo，用于确认客户端和界面行为，不表示真实服务已联调。
- **组织范围**：页面当前选择的 Keylo 组织。前端刷新组织数据；Keylo 仍对每次请求执行授权。
