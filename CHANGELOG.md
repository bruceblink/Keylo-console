# Keylo Console 更新记录

## 未发布

- SaaS 安装向导使用站点名称初始化平台运营方，不再创建客户租户。首次安装须配对 Keylo OpenAPI 1.26.0。

## [1.1.0-rc.1] - 2027-01-01

Keylo Console 1.1.0-rc.1

对比范围：`v1.0.3..2012b9a2e66978cf0294b72c6074c502ebf94aeb` 发布日期：2027-01-01（UTC，拟定）

本节记录候选变更。配对 Keylo `3.1.0-rc.1` 的[提交](https://github.com/bruceblink/Keylo/commit/3af52f43e25a206cd3530643ac3674667b2c5e4c)和规格摘要见[版本基线](docs/versions.md)。
本次准备不创建标签或 Release。实际发布状态以对应 GitHub Release 和 Tag 为准。

### 🚀 新功能 / Features

- 安装和本人启用验证器时一次展示离线恢复码。用户可用密码和恢复码更换验证器，并重新登录。
- 本人账户支持绑定和验证邮箱。已取得恢复资格的用户可通过邮件重置密码，原验证器继续生效。

### 🐛 问题修复 / Bug Fixes

- 调整窄屏表格、页面层级和搜索操作布局，改善加载指示和参数内容显示。

### 🔒 安全 / Security

- 邮箱绑定和重发要求本人复验。一次性链接仅在明确确认后提交，密码重置后撤销旧会话。

### 🧰 维护、文档与测试 / Maintenance, Docs & Tests

- 配对 Keylo OpenAPI `1.25.0`，共 158 个操作。补充邮箱、密码恢复和验证器的无头测试及本机邮件联调说明。

---

**Full Changelog** · [v1.0.3...2012b9a](https://github.com/bruceblink/Keylo-console/compare/v1.0.3...2012b9a2e66978cf0294b72c6074c502ebf94aeb)

## [1.0.3] - 2027-01-01

Keylo Console 1.0.3

对比范围：`v1.0.2..v1.0.3` 发布日期：2027-01-01（UTC，拟定）

本版本配对 [Keylo v3.0.4](https://github.com/bruceblink/Keylo/releases/tag/v3.0.4)，标签指向[提交](https://github.com/bruceblink/Keylo/commit/00c0b18a001eba122a2a7fbda83f61f82953b5be)。Console 正式发布前核对标签、提交和配对摘要。实际发布状态以 GitHub Release 和 Tag 为准。

### 🚀 新功能 / Features

- 会话页面显示剩余空闲和绝对期限，支持主动续期和退出。多个标签页同步会话状态。
- 平台参数提供会话安全策略配置。具名平台管理员使用验证器完成敏感修改。
- 个人账户支持使用密码和验证码绑定或停用验证器。操作成功后需要重新登录。

### 🔒 安全 / Security

- 会话到期后清理页面和缓存。续期失败时提供重试，绝对期限不可延长。
- 会话安全策略修改使用版本校验。强制使用验证器的账号无法自行停用。

### 🐛 问题修复 / Bug Fixes

- 工作区保存期间不再显示结果未知提示。请求中断或结果无法确认时仍可查询原操作，避免重复写入。
- 工作区页面保存时在标签栏底部显示加载进度，支持减少动态效果的系统设置。

### 🧰 维护、文档与测试 / Maintenance, Docs & Tests

- 配对 Keylo OpenAPI `1.23.0`，共 149 个操作。更新部署兼容范围和发布顺序。
- 增加会话切换、过期、跨标签同步和验证器管理的无头测试。

---

**Full Changelog** · [v1.0.2...v1.0.3](https://github.com/bruceblink/Keylo-console/compare/v1.0.2...v1.0.3)

## [1.0.2] - 2027-01-01

Keylo Console 1.0.2

对比范围：`v1.0.1..v1.0.2` 发布日期：2027-01-01（UTC，拟定）

本版本候选配对 [Keylo 3.0.3 提交](https://github.com/bruceblink/Keylo/commit/2829cda12057eaf1c3a5f6d3f4ce4732afd89ef1)。发布须核对标签与提交一致并完成验收。实际发布状态以 GitHub Release 和 Tag 为准。

### 🚀 新功能 / Features

- 支持从 Console 管理上游身份源、工作负载身份、信任域和证书签发策略，并核对敏感操作结果。
- 组织成员支持查看和重发本人邀请。角色页面支持编辑权限，目录支持跨页搜索和筛选。
- 消息中心支持公告和审批相关操作。平台及组织看板展示审计分析，工作区统一相关页面。

### 🐛 问题修复 / Bug Fixes

- 恢复会话时避免登录页闪现，默认进入管理概览。改善窄屏导航、表格和表单布局。
- 统一文件与 CSV 下载响应头，避免重复发送 `nosniff`。

### 🧰 维护、文档与测试 / Maintenance, Docs & Tests

- 更新配对 Keylo OpenAPI 至 `1.21.0`，共 142 个操作。构建与镜像元数据使用同一配对清单。
- 扩展安装、MFA、OIDC、角色权限、身份源和工作负载操作的无头测试，更新双语使用指南。
- 更新部署说明。旧系列进入 Keylo 3.0 须全新安装，已安装的 3.0.2 升级时保留原数据库、管理员及 TOTP。

---

**Full Changelog** · [v1.0.1...v1.0.2](https://github.com/bruceblink/Keylo-console/compare/v1.0.1...v1.0.2)

## [1.0.1] - 2026-12-30

Keylo Console 1.0.1

对比范围：`v1.0.0..v1.0.1` 发布日期：2026-12-30（UTC，拟定）

本版本候选配对 [Keylo 3.0.2 候选](https://github.com/bruceblink/Keylo/commit/c2bc43acaf8703ddc31741ae3b88b38fb5856b4e)。实际发布状态以 GitHub Release 和 Tag 为准。

### 🐛 问题修复 / Bug Fixes

- OIDC 授权登录使用 Console 会话。需要双因素认证的账号完成验证后才能继续授权。

### 🧰 维护、文档与测试 / Maintenance, Docs & Tests

- 将配对的 [Keylo OpenAPI 来源](https://github.com/bruceblink/Keylo/blob/c2bc43acaf8703ddc31741ae3b88b38fb5856b4e/docs/design/keylo.openapi.json)固定到 3.0.2 候选提交。接口版本仍为 `1.16.1`，共 135 个操作，SHA-256 为 `b9c54345718d117ea93d0ce52e248395b92c8a82ae3ad0deb87eabdb7bd9df05`。
- 发布镜像元数据记录 Keylo 3.0.2 配对信息，版本源码与许可入口使用 Console 1.0.1。

---

**Full Changelog** · [v1.0.0...v1.0.1](https://github.com/bruceblink/Keylo-console/compare/v1.0.0...v1.0.1)

## [1.0.0] - 2026-12-29

Keylo Console 1.0.0

对比范围：`v0.1.0-rc.1..v1.0.0` 发布日期：2026-12-29（UTC，拟定）

Console 作为独立浏览器前端交付，通过同源代理连接配对的 Keylo 服务。本节为版本准备，实际发布日期和发布状态以对应 GitHub Release 与 Tag 为准。Keylo 3.0 必须重新安装，不支持旧版原地升级或数据迁移。

### 🚀 新功能 / Features

- 支持个人工作台标签恢复与固定。字典和字典任务列表支持筛选，组织字典支持按权限删除。
- 支持删除未被引用的组织文件和本人成功导出的结果文件。任务历史及审计记录继续保留。
- 支持组织公告归档审批和审计动作、结果筛选。
- 展示有记录的公告发布次数和写入的站内收件记录数。收件记录数不代表已读数、独立用户数或外部送达率。
- 提供平台身份源、证书、信任域、证书签发策略及工作负载身份目录。
- 支持平台身份源启停、证书撤销、信任域停用、策略草稿激活，以及工作负载绑定停用和撤销。相关操作显示目标及影响，并核对原操作回执。
- 平台工作台、审计和看板展示相关操作。工作负载状态只影响指定绑定，事件异步同步。

### 🐛 问题修复 / Bug Fixes

- 修复访问提示的链接语义，完善窄屏和键盘交互检查。
- 写入发生版本冲突或权限变化后刷新相关数据。结果未知时查询原操作回执，避免重复写入。

### 🔒 安全 / Security

- 按平台读写权限限制敏感操作，校验强 ETag、操作 ID 和本人 TOTP。工作负载绑定的可选原因仅保存在后端绑定记录中，不写入浏览器持久存储或操作回执。
- 登录页和管理台提供当前版本的源码与许可入口。分发保留 AGPL-3.0-only、Verluma 和 shadcn 的 MIT 声明及依赖许可。

### 🧰 维护、文档与测试 / Maintenance, Docs & Tests

- Console 仅保留前端工作区。Keylo 服务、数据库和后台任务独立部署。
- CI 共用依赖安装和生产构建，按变更路径选择检查。无头测试覆盖接口配对、权限变化、冲突和回执恢复。
- 提供 linux/amd64 和 linux/arm64 Docker 镜像、镜像元数据及 SHA-256 校验清单。镜像保留许可声明，页面提供运行版本的源码入口。
- 配对 Keylo v3.0.0。OpenAPI 版本为 `1.10.0`，共 123 个操作。固定[接口来源](https://github.com/bruceblink/Keylo/blob/fac6f29a9cb350f1ade98c185d0ee0f64e0f586c/docs/design/keylo.openapi.json)的 SHA-256 为 `c130890b1b527105d51d0ccbd06b8c19d528400db6af12031f326821eb284a1d`。`image-metadata.json` 记录镜像摘要和 Keylo 配对信息。

---

**Full Changelog** · [v0.1.0-rc.1...v1.0.0](https://github.com/bruceblink/Keylo-console/compare/v0.1.0-rc.1...v1.0.0)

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
