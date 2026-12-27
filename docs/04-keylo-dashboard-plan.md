# Keylo Console 概览看板产品设计与开发计划

## 1. 用户目标与基线

2026-12-26 用户明确指出 Verluma 演示站的概览看板有产品价值。参考目标是红框内的数据分析工作区，而不是复刻演示数字、账户或完整旧后端。保留现有 Keylo Rust 服务、认证与授权边界。

- [Verluma 固定源码](https://github.com/zhe-qi/verluma/tree/0fa0b88244fa806cac8b59c5eebdb6b14e24b070)；[演示站](https://demo.zheqi.mom/)。
- Console P0 [合并提交](https://github.com/bruceblink/keylo-console/commit/d9591eabbc87f9904f8c40ca426e551e541aefde)，源候选 `6faf878ac4f9389cc0ac7d5d3c5d7a3b0d230c11`，Keylo 主线 `ad43ddec9c27df65d88c73f388b80e48707322bf`。P0 通过四项 CI、真实配对三项并已合并；成员详情 PR #101 在途，后续按实际合并提交重新固定。
- 截图中可见四张 KPI 卡、双序列操作趋势/周期选择、登录终端环图、健康雷达、热门模块 Top 5、关键动态。其布局是产品参考，不代表 Keylo 目前拥有这些统计。

## 2. 产品布局与交互

- 工作区顶部保持系统范围和当前组织可辨识。桌面 4 张 KPI 卡；中屏两列；窄屏单列或两列以实测文字完整性为准。每项显示指标名称、单位、时间区间、数据新鲜度及有效比较值；没有比较基数时不显示增长百分比。
- 主行采用趋势图与登录来源分布的约 2:1 布局，7 天、30 天、13 周由明确周期选择控制，使用统一的 UTC 半开时间窗与 observed_at；13 周为 91 天，不与历史 90d 名称混用。较窄宽度转换为单列，图表带文本总结和数据表备选，不依赖颜色辨识成功、失败或曲线。
- 下行按用户第二张截图完整保留三个等宽面板：系统健康雷达、热门模块 Top 5、最近关键动态。桌面保持三栏，中屏可两栏，窄屏纵向排列。
  - 健康雷达：参考六维结构（范围内登录安全、回调成功、导出稳定、导入通过、账号启用、通知触达）。当前值与健康基线用实线/虚线区分；只有具有真实数据、可解释统一量纲且实际配置目标/上一周期基线时显示对应维度。不将缺失填为 0、不硬编码上游95/85目标；不足维度使用可解释指标列表。
  - 热门模块 Top 5：按真实管理操作计数排序、稳定并列规则、全范围分母、计数及占比；区分未知模块，0 条为空态。点击仅进入实际有访问权限的模块或相关审计。
  - 最近关键动态：最多10条带类型、时间、事件标题与可见范围的安全摘要；审计、异常登录、公告分别遵循各自可见规则，去重和稳定排序。缺登录事件时只提供真实审计/公告，不显示虚构安全事件。
- 明暗模式由现有 ThemeProvider 控制；使用语义色、字体、焦点样式与 reduced-motion，保留翻译、键盘、移动抽屉及原有公告和欢迎信息。

## 3. 现成前端证据与复用边界

Console 候选 `apps/admin/src/keylo/workbench.tsx` 的 WorkbenchPanel 已通过 scopeVersion 隔离、现有 getWorkbench/getOrganizationWorkbench 读取及错误处理；WorkbenchContent 已呈现真实的资源计数、公告和最近活动。现有 `business-contracts.ts` 严格约定 recent_activity 最多 5 项，公告最多 10 项，成员计数按权限可省略；不可从最近列表反推总量或趋势。

仓库已继承 `apps/admin/src/features/dashboard/dashboard-charts.tsx` 的 KpiSparkline、TrendCard、ClientDistributionCard、HealthRadarCard，以及 `dashboard-panels.tsx` 的 KpiCard、ModuleRankCard、ActivityFeedCard；Recharts 由现有包管理。复用其 ChartContainer、Card、渐变、空态、对齐、布局和交互。旧 DashboardKpi/Trend 等数据类型与旧服务语义绑定；应提取必要的展示型组件和中立类型，不能直接接旧 oRPC 请求，也不能沿用旧异步未安装时以 0 表示规则。

## 4. 实施顺序与真实数据

D0 已完成 P0 外壳：67 项浏览器接口测试、320/390px 移动导航、明暗截图、真实 PostgreSQL/Keylo/Chromium 安装会话、审批、文件任务 3/3；全量 CI 通过并正常合并。

D0 导航历史补验基于主线 `f9d4a37f72f9bf330aa78dd3d4ecad1b075c8738`。旧实现的两条红测发现，320/390px 移动抽屉在浏览器后退后仍保持打开。键盘调整侧栏宽度的持久化和关闭后的焦点恢复原已通过。修复在 Keylo Console 移动导航中处理 `popstate`，公共侧栏保持不变。修复后外壳模拟测试 8/8 通过。

真实有界面 Chromium 使用 Playwright 1.66.1、macOS ARM64 和 Docker PostgreSQL 17.12。数据库通过 `127.0.0.1:55432` 访问，运行角色受限。Vite 的 5173 端口连接 Keylo `246cf09274ae3495187bcbb5cdbf80b3ecafa09a` 的 2345 端口。安装会话 1/1、`real console navigation history` 1/1 通过。测试覆盖 320/390px 前进和后退、导航选中项、Escape 和显式关闭后的焦点，以及桌面 ArrowLeft/ArrowRight 每次调整 16px 和刷新后保留宽度。临时数据库和角色清理核对结果为 `0|0`。

冻结候选使用 `KEYLO_OPENAPI_FILE` 指向主线固定的 Keylo `eade83f` 规格。版本为 `1.5.0`，SHA-256 为 `fb318f8ee506463158afc63f6b7a24b92d95502850218105e8607f960f58c42c`。真实界面使用上文的 Keylo `246cf09`，两项验证分别记录。

执行 `pnpm test --maxWorkers=4`，1,987 项通过、77 项跳过、0 项失败，234 个文件通过、13 个跳过。执行 `PLAYWRIGHT_CHANNEL=chromium pnpm --filter @likanug-console/admin test:e2e:keylo --workers=1`，71/71 通过。`pnpm run check:static` 和 `pnpm build` 通过，静态检查保留已有 1 条告警。

本次修复是独立候选，其 CI 和合并仍待确认。

D1 真实管理看板（独立于工作区标签、搜索和其他 P2 列表的开发）：

- 后端使用现有平台/组织审计表的作用域、可见权限、明确时间窗及实际操作事件，提供管理操作量、操作趋势、管理操作用户去重、热门模块和最近关键动态。确认相关迁移 `migrations/20261227090000_add_console_organization_operations.sql:31–54,70–80` 和 `20261227110000_add_console_business_foundation.sql:29–43,75–85` 的隔离、复合时间索引和 FORCE RLS；遵循 `src/keylo_console/organization_receipt_routes.rs:126–192` 的现有 audit.read 权限，以及 `business_write.rs:185–229` 的事务授权语义。固定允许的 action 到模块映射；无任意用户提交 SQL 或任意过滤表达式。
- 当前已有资源计数继续呈现，增加已具备真实数据的视觉卡片。管理操作者去重时排除 `approval_expiry.rs:17,50–77` 的 SYSTEM_ACTOR（真实后台过期 Worker），系统动作仍可计入明确命名的管理操作量。管理操作者去重与活跃登录用户分别命名，不将任何会话数、审计主体或匿名请求冒充真实登录去重。当前 `sessions.rs:141–153,297–321,350–365,439–443,464–475` 只提供有效会话谓词并删除/重建会话；`session_routes.rs:194–302,306–425` 的失败计数用于锁定，并非持久化尝试记录。
- 第一切片考虑独立 `GET /api/v1/platform/dashboard/metrics` 与组织范围 path，保留现有 workbench 接口；采用显式状态 available（含真实 0）、no_samples、forbidden、module_disabled、not_recorded、unavailable，非 available 的 value 为 null 或按授权省略。时间覆盖未知时不能宣称完整历史。第一切片以真实审计数据和有审计权限的账户为目标，未授权内容不展示；同时保留普通成员当前允许的个人工作台内容。可并行保留后续 P1/P2。

D2 登录统计：补齐持久化登录尝试事件的身份、时间、结果、范围和粗粒度渠道。只存必要字段，不记录密码、认证材料、原始敏感请求或完整 User-Agent。明确 MFA 挑战与完成、重复事件、失败（包括未知用户）、回滚、锁定、跨组织及历史不可用。支持登录成功率、活跃登录去重和终端分布；不对现有无历史的期间回填为 0。

D3 异步任务健康：先限定实际字典导入/导出终态及权限范围。展示已完成/失败的比率、分母、queued/running/cancelled 单独计数。按实际领域逐渐整合其他任务（Webhook、调度、文件等），不同生命周期分别定义健康和可用性。禁止将未实现模块算入分母。

D4 真正健康诊断与联合部署验收：每一健康维度有可解释实际数据、目标阈值及权限；组织成员启用率可按 `organization_store.rs:72–88` 当前成员状态计算，不称平台或历史启用率；DB/缓存 readiness 仅即时技术状态，Prometheus 进程计数不作为历史租户数据。公告动态复用 `announcement_store.rs:263–375` 的公开可见范围，通知触达暂无有效记录。不具备数据的维度不凭空出现。性能、采集保留、安全、分页和可见性稳定后再实现跨期间对比与更多看板配置。

## 5. 验收

- 真实 PostgreSQL 多组织合成数据，明确边界时间、去重、重复事件、分母为零、上一周期零、无样本、事件保留不完整、未授权、禁用模块、scopeVersion 变化、拒绝权限和旧响应丢弃。
- 数据窗口有界，不扫描任意历史，不从前端最近列表推算总体统计；EXPLAIN 实际查询计划，记录索引/执行时间。接口冲突与 4xx/429/5xx 有合理错误态和手动重试。
- 真实浏览器：1440/1024/768/390/320px、明暗、中英、键盘、文本和图表备选、长名称以及空状态；固定合成 fixture 的真实数据和配对双仓提交。基础视觉测试不等同真实数据、权限或生产验收。
- 以独立 PR 渐进提交、正常 CI 和配对验收后合并，不改变在途候选或用户工作区，不操作演示站、生产数据或当前部署。

### D1 组织审计指标首切片本机验收

Keylo 配对提交为 [925b348d21fc59388a7842471ca14cb9eb860c72](https://github.com/bruceblink/Keylo/commit/925b348d21fc59388a7842471ca14cb9eb860c72)。OpenAPI 版本为 `1.7.0`，文件 SHA-256 为 `0f3449c1e707ab257a4d835e6feae73ed9bcc7c979dd4f3344cdc0d9b5bbf080`。

本机使用 macOS ARM64、Rust 1.100.1 和 Docker PostgreSQL 17.12。数据库测试使用隔离库和非属主受限运行角色。OpenAPI 规格测试 46/46 通过，`keylo_console_organization` 真实数据库测试 1/1 通过。Console 客户端测试使用同一份 OpenAPI。

单个 Vite 实例通过 5173 连接 2345 上的 Rust 服务。最终按需加载图表的版本通过真实有界面 Chromium 组织看板测试 1/1。测试覆盖 1440、1024、768、390、320px 宽度，键盘切换周期、展开数据表、明暗切换、切换英语后重载，以及普通成员不发起统计请求。看板读取已记录的组织审计事件，显示当前与上期计数、趋势和数据表。历史覆盖范围未知，页面显示该限制。

当前定向配对测试 64/64 通过，冻结候选的 Console 接口契约 E2E 68/68 通过。零记录和连续 7 天空桶已通过模拟测试验证。冻结候选使用 `KEYLO_OPENAPI_FILE` 执行 `pnpm test --maxWorkers=4`，1,991 项通过、77 项跳过、0 项失败，235 个文件通过、13 个文件跳过。静态检查和生产构建通过。静态检查保留已有的 `admin-components.browser.test.tsx:262` 告警。生产构建入口 JS 为 221.05 kB，gzip 后 71.97 kB。图表代码在授权数据加载成功后单独导入，图表包为 372.33 kB，gzip 后 106.79 kB。

隔离库中使用非属主运行角色执行一次 `EXPLAIN ANALYZE`。13 周本期与上期合计 182 天，库内只有 2 条合成记录。计划为 Aggregate → Sort → Index Scan，使用 `idx_console_org_audit_request`，查询执行 0.220 ms。该结果仅记录小样本查询计划。

该组织候选的验收覆盖组织审计汇总。长组织名称、专门构造的空状态与历史覆盖缺失场景仍需单独验证。该候选尚未实施平台统计、登录统计、任务健康及完整 D1 后续指标。该候选的全量 CI 和生产环境在本机验收时尚未确认。

### D1 平台审计看板本机验收

Keylo 配对提交为 [5aaf0daf49b060c47e8e8688dd5bacc69c5a544f](https://github.com/bruceblink/Keylo/commit/5aaf0daf49b060c47e8e8688dd5bacc69c5a544f)。[Keylo PR #103](https://github.com/bruceblink/Keylo/pull/103) 的两项工作流均通过。OpenAPI 版本为 `1.8.0`，包含 70 个已实现操作，文件 SHA-256 为 `73239a38ec96c57b5c8a727fe3a221e2194e8a83f182234f331f20075b4cd6ec`。

Console 本次增量基于已验收的组织看板 [PR #10](https://github.com/bruceblink/keylo-console/pull/10) 提交 `0ea1330c224f7e6c47633a988aa90531e2aaa9d7`。平台审计范围独立切换，切换时保留本次选择的周期。工作台其它数据继续使用当前组织。平台看板展示已记录的管理操作总量、成功数和失败数，并说明历史覆盖范围未知。平台权限单独检查，缓存按范围隔离。撤销权限后清除旧数据，收到 403 后不重复请求平台统计。

本机使用 macOS ARM64、Rust 1.100.1 和 Docker PostgreSQL 17.12。数据库通过 `127.0.0.1:55432` 访问，运行角色不是数据库属主，也没有 `BYPASSRLS`。Vite 的 5173 端口连接 Keylo 的 2345 端口。验收结束后核对临时数据库和角色均已清理，查询结果为 `0|0`。

Playwright 1.66.1 运行真实有界面 Chromium。安装会话 1/1、平台真实空态及两种范围真实写入和无权访问 2/2、原组织回归 1/1 均通过。定向模拟测试 8/8 通过，包含 403 后不重复请求平台统计的检查。

使用固定后端 OpenAPI 执行 `pnpm test --maxWorkers=4`，1,994 项通过、77 项跳过、0 项失败。235 个测试文件通过、13 个跳过。执行 `PLAYWRIGHT_CHANNEL=chromium pnpm --filter @likanug-console/admin test:e2e:keylo --workers=2`，75/75 通过。静态检查和生产构建通过，静态检查保留已有告警。

平台查询的 `EXPLAIN ANALYZE` 覆盖 13 周本期和上期，共 182 天。数据库仅有 1 条合成记录，计划使用 `idx_console_platform_audit_page` 的 Index Scan，执行时间为 0.107 ms。该结果仅用于核验小样本查询计划。

当前候选的正式 CI、合并及生产环境尚未验收。D1 后续统计、D2 登录统计、D3 任务健康和 D4 健康诊断仍待完成。

### D1 管理用户、模块排行和关键动态配对验收

Keylo 候选为 [PR #104](https://github.com/bruceblink/Keylo/pull/104) 的 [246cf09274ae3495187bcbb5cdbf80b3ecafa09a](https://github.com/bruceblink/Keylo/commit/246cf09274ae3495187bcbb5cdbf80b3ecafa09a)。OpenAPI 版本为 `1.9.0`，包含 72 个已实现操作，文件 SHA-256 为 `4cf0b0e12e59e380dc3293def6ba377d455d3dfc6a59c3d9c1d908ff712b9630`。

新增平台和组织的 `/dashboard/insights` 接口。平台要求 `platform.audit.read`，组织要求当前组织的 `organization.audit.read`。接口在同一详情事务内使用统一观测时刻，按 UTC 半开时间窗统计 7 天、30 天或 13 周。本期与上期长度相同，历史覆盖范围未知。

- 管理用户按审计主体去重，包含失败和拒绝记录，排除系统主体及受邀者自行接受邀请的记录。该数值不代表登录活跃用户数。
- 模块按本期全范围记录数计算占比，包含审批到期等系统事件。返回固定排序的前五项和全量分母。未知操作归入 `other`，接口不返回原始操作文本。
- 关键动态最多返回 10 条，按时间和稳定排序规则排列，只返回安全摘要字段。页面按当前范围和权限展示。

Console 本次增量基于已验收的 [PR #11](https://github.com/bruceblink/keylo-console/pull/11) 提交 `d5c8b566b05b25641ac25a51ba5e1663197816f5`。该 PR 的 CI 已全部通过。

Keylo 工作区格式、编译检查、严格 Clippy 和构建通过，接口规格测试 48/48 通过。Docker PostgreSQL 17.12 的首轮测试 4/4、冻结候选新增用例 1/1 通过。测试前后均核对临时角色和数据库数量，结果均为 `0|0`。

使用固定后端 OpenAPI 执行 `pnpm test --maxWorkers=4`，1,999 项通过、77 项跳过、0 项失败，236 个文件通过、13 个跳过。执行 `PLAYWRIGHT_CHANNEL=chromium pnpm --filter @likanug-console/admin test:e2e:keylo --workers=2`，82/82 通过。静态检查和生产构建通过，静态检查保留已有 1 条告警。

只读 `EXPLAIN ANALYZE` 覆盖 13 周本期与上期，共 182 天。平台和组织各使用 3 条合成记录。三条平台查询使用 `idx_console_platform_audit_page`，组织查询使用 `idx_console_org_audit_request` 或 `idx_console_org_audit_page`。该小样本仅用于查询计划核验。

本候选在全新隔离库中通过真实有界面 Chromium 复验。使用 Playwright 1.66.1、macOS ARM64 和 Docker PostgreSQL 17.12。数据库地址为 `localhost:55432`，Vite 的 5173 端口连接 Keylo `246cf09` 的 2345 端口。运行角色受限。验收结束后，临时库和角色清理核对结果为 `0|0`。

安装和会话测试 1/1、`real dashboard insights` 1/1、原组织看板回归 1/1 均通过。新增测试覆盖双范围空态、平台字典与参数、两个组织管理员的三次操作去重、排行分母和占比、关键动态、审计入口、窄屏及普通成员访问返回 403。

本次验收覆盖 D1 已记录管理操作的用户去重、模块排行和关键动态。当前 Console 候选的 GitHub CI 仍在执行，合并、部署和生产环境尚未验收。D2 登录统计、D3 任务健康及 D4 健康诊断仍未完成。

### D1 详情拒绝路径修复本机验收

双仓基线为 Keylo `59a40fd6b8f10e96f0e562bc664e828655b274fa` 和 Console 原主线 `6ffb85e4ed61f7a46cb1b36aea0df7f9b4966fce`。详情接口收到 403 或 404 时，Console 使用独立的 `deniedPath`，原 `metrics` 查询仍可访问。刷新权限后可重试详情。详情面板单独显示其事务的 UTC 时间窗，并说明管理用户去重排除受邀者自行接受邀请，未知操作归入 `other`。

定向模拟测试 17/17 通过。详情独立拒绝和恢复通过模拟接口测试，真实权限撤销仍待验证。静态检查和生产构建通过，静态检查保留已有 1 条 lint 告警。

使用 Playwright 1.66.1 在有界面 Chromium 中验收。Docker PostgreSQL 17.12 使用隔离库和非属主运行角色。安装会话、真实 insights 和组织看板回归各 1/1 通过。验收后核对临时数据库和角色清理结果为 `0|0`。

使用 `KEYLO_OPENAPI_FILE` 指向本机 Keylo 主线 1.9 规格，执行 `pnpm test --maxWorkers=4`，1,999 项通过、77 项跳过、0 项失败，236 个文件通过、13 个跳过。执行 `PLAYWRIGHT_CHANNEL=chromium pnpm --filter @likanug-console/admin test:e2e:keylo --workers=1`，全量浏览器接口测试 91/91 通过。部署和生产环境尚未验收。

### D1 组织看板真实权限撤销验收

Keylo 运行基线为 `59a40fd`，测试数据准备程序的源码提交为 `396361f0197b16239cbb75cbadff410b316bfede`。Console 基线为 `088af78` 加本轮测试增量。使用 Docker PostgreSQL 17.12，端口为 `127.0.0.1:55432`。数据库使用隔离库和非属主受限运行角色。Vite 的 5173 端口连接 Keylo 的 2345 端口。

在独立隔离库准备时设置 `KEYLO_E2E_AUDIT_READER=1`。该开关仅用于新增测试。默认成员无审计权限的用例须在未启用开关的独立测试库运行，以保留原用例预期。管理员通过真实成员角色 PUT 撤销审计读取权限，再使用新 ETag 恢复角色。受影响成员保持原会话，选择 13 周后触发 403。指标和详情接口均返回真实 403，页面清除对应数据。撤销后刷新页面不再请求受限接口。普通工作台接口仍返回 200。恢复角色并刷新会话后，指标和详情接口均返回 200。

Playwright 1.66.1 使用有界面 Chromium。真实安装与会话测试 1/1、`real dashboard permission revocation` 1/1 通过。验收后核对临时数据库和角色清理结果为 `0|0`。

Console 静态检查和生产构建通过，静态检查保留已有 1 条 lint 告警。Vitest 共 1,999 项通过、77 项跳过、0 项失败。Keylo 格式检查、严格 Clippy 和构建通过，测试数据准备检查 4 项通过，隔离数据库测试数据准备 1 项通过。

本次只验证本机组织级权限撤销和恢复。平台真实权限撤销、生产环境及完整 D1 验收尚未验证。

### D1 趋势摘要本机验收

Console 产品基线为 `9060d299f739dfee10d7113d65e85a3ce771e8ad` 加本轮摘要增量。Keylo 配对提交为 `396361f0197b16239cbb75cbadff410b316bfede`。摘要复用接口已返回的 UTC 分段计数，用文字说明首次达到最大值的区间。真实零记录单独显示，历史覆盖说明和数据表继续可用。旧实现的零记录断言失败，修复后通过。

本机使用 Docker PostgreSQL 17.12 隔离库。Vite 的 5173 端口连接 Keylo 的 2345 端口。真实安装测试 1/1、平台空值和有数据看板测试 2/2、组织看板测试 1/1 通过。测试覆盖中英文、周期切换、键盘操作和真实数据的首次峰值。验收后临时数据库和角色清理核对结果为 `0|0`。

静态检查和生产构建通过，静态检查保留已有 1 条 lint 告警。使用配对 OpenAPI 执行 `pnpm test --maxWorkers=4`，1,999 项通过、77 项跳过、0 项失败。执行 `PLAYWRIGHT_CHANNEL=chromium pnpm --filter @likanug-console/admin test:e2e:keylo --workers=1`，接口约定测试 92/92 通过。生产环境尚未验收。

### D1 平台同会话撤权和长组织名本机验收

Keylo 配对提交为 `1b51052c96a562ed622892dc75dbe0061566764c`。本机测试使用与该提交相同的代码树。Console 基线为 `911479e` 加本轮回归增量。使用 Docker PostgreSQL 17.12 隔离库和非属主受限运行角色。Vite 的 5173 端口连接 Keylo 的 2345 端口。

复现时，在独立隔离库准备程序和真实浏览器测试中都设置 `KEYLO_E2E_PLATFORM_AUDIT=1`。浏览器测试还须设置 `KEYLO_E2E_REAL=1` 和 `KEYLO_E2E_KEYLO_DIR`，并沿用现有真实测试的安全环境。测试凭据仅在当前进程安全提供。`revoke_platform_audit_fixture` 和 `restore_platform_audit_fixture` 只修改平台审计绑定，并在 `finally` 中恢复。

有界面 Chromium 的真实安装测试 1/1、平台撤权测试 1/1、平台看板测试 2/2、组织看板测试 1/1 通过。真实浏览器通过统一 API 核对同一会话中两个平台接口依次返回 200、403、200。回退组织后两个接口仍返回 200。刷新时不再发起额外的平台请求。

长组织名测试覆盖计划中的 1440、390、320px 宽度。页面无横向溢出，键盘可操作数据表。验收截图已保存在外部验收材料中。临时数据库和角色清理核对结果为 `0|0`。

浏览器接口约定测试 92/92 通过。Rust 格式检查、严格工作区 Clippy 和测试数据准备检查 5 项通过。Console 静态检查和生产构建通过，静态检查保留已有 1 条 lint 告警。生产环境仍待后续验收。

### D2 登录尝试记录本机验收

Keylo 成品提交为 `673c7275b462ee6eb811790c8d6607e9fa24018a`，配对 Console 提交为 `8ff4623055903d899a99254bfc0af4a46cf83388`。本机使用 Docker PostgreSQL 17.12 隔离库和 Rust 1.100.1。

每次通过入口限流的密码提交最多创建一条登录尝试记录。未知账号的 `user_id` 为空。短暂的共享 MFA 锁生效时，尚未耗尽次数的请求保持 `pending`，每个请求输错五次后变为 `locked`。MFA 验证成功时更新原尝试。敏感操作复验和组织切换不创建登录尝试。

服务确认会话有效后，写入本次实际选择的组织和租户。未选择组织时对应字段保持空值。持久化记录只保存 Web、粗分设备类型和必要元数据。成功记录写入失败时，服务拒绝发送会话，并尝试撤销未交付的会话。迁移 `20261227180000` 不补写旧数据，启用 FORCE RLS。写入仅允许全局作用域，租户仅能读取归属本租户的记录。

旧接入的测试断言 `expected one new login attempt` 失败。修复后执行 `cargo test --offline --locked --test keylo_console_session -- --ignored --test-threads=1`，登录尝试、共享锁恢复、持久化故障和原会话测试 4/4 通过。Rust 格式检查、严格工作区 Clippy 和锁文件构建通过。

单个 Vite 实例通过 5173 连接 Keylo 的 2345 端口。有界面 Chromium 的 `real installation and session` 和 `real business mfa` 各 1/1 通过。实际数据库新增两条成功记录，密码和 MFA 登录各一条，敏感操作复验未新增记录。使用含数据的隔离库直接重放新 SQL 通过，重放前后计数一致。临时数据库和角色清理核对结果为 `0|0`。

D2 仍需实现统计读取 API 和页面，并确定数据保留与历史覆盖的统计口径。生产环境尚未验收。
