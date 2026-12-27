# Keylo Console 更新记录

## [0.1.0-rc.1] - 2026-12-27

Keylo Console 0.1.0-rc.1

对比范围：`c785282dbad4baf41e10636b0dbe3f400f099c5b..v0.1.0-rc.1` 发布日期：2026-12-27

首个预发布版本。Console 与 Keylo 独立部署，使用同源浏览器会话连接后端。

### 🚀 新功能 / Features

- 提供安装、登录、多因素验证、个人资料和账号恢复页面，统一品牌、主题与中英文界面。
- 支持组织切换、成员邀请与管理、部门层级、角色权限及审计。组织角色变更可预览成员影响并核对操作回执。
- 提供平台和组织工作台、审计统计、登录统计及健康诊断，按当前权限显示数据。
- 支持字典、参数、公告、文件、导入导出任务和公告审批。消息中心支持搜索、筛选、分页、已读和星标。
- 提供平台账号目录与状态管理，支持 OIDC 同意和账号恢复流程。

### 🐛 问题修复 / Bug Fixes

- 改善窄屏导航、表格与详情布局。登录表单可在会话检查期间显示。
- 写入发生版本冲突或结果未知时，页面支持重新核对数据或查询原操作回执。

### 🔒 安全 / Security

- 直接使用 Keylo 统一 API，按当前会话、组织和权限控制页面与操作。写入携带防伪令牌、操作 ID 和接口要求的版本信息。
- 保留上游和第三方许可声明。网络部署须向使用者提供当前运行版本的对应源码。

### 🧰 维护、文档与测试 / Maintenance, Docs & Tests

- 增加无头浏览器、接口配对和真实服务集成测试。测试覆盖权限变化、组织切换、并发冲突和回执恢复。
- 配对 Keylo [v3.0.0-rc.3](https://github.com/bruceblink/Keylo/releases/tag/v3.0.0-rc.3)，后端提交 `7bd18e24774ddca117e894b0ab8ff6fdb1aea9cd`。
- OpenAPI 产品版本为 `1.10.0`，共 97 个操作。固定 [配对规格](https://github.com/bruceblink/Keylo/blob/66e77fe0154491b4ad26531148802084aa0b62f9/docs/design/keylo.openapi.json) 的 SHA-256 为 `5934925aea7133245b36675ef1a5fdbd1766ee00833dbb5d2f871aff6a1a3290`。后端预发布提交中的规格字节与该文件一致。
- 提供静态资源包、对应源码包和 SHA-256 校验清单。部署与回退见[部署指南](https://github.com/bruceblink/Keylo-console/blob/v0.1.0-rc.1/docs/deployment.md)。

---

**Full Changelog** · [查看首版标签的提交历史](https://github.com/bruceblink/Keylo-console/commits/v0.1.0-rc.1/)
