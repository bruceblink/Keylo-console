# 测试命令与约定

## 分层与命令

局部间距、颜色或静态文案微调先复核差异。普通改动优先跑定向测试或文件级 lint，已通过的检查无需为提交重复执行。普通管理台源码可用 `pnpm verify --changed --quick`，保留类型、lint 和原有单测选测，跳过浏览器和端到端测试。指定基线、删除、修改测试文件或混入管理台源码以外的文件时自动恢复常规计划。

跨模块、关键交互、认证、权限、数据写入或影响不明时，预览并执行常规计划。

```bash
pnpm verify --changed --plan
pnpm verify --changed
```

想复现一个问题时，直接指定测试文件。例如 `pnpm test apps/api/src/features/users/logic.test.ts` 只运行用户模块的逻辑测试。文件名写错、没有匹配的用例时，命令会失败。还没有 Git 历史的新工程也可以这样运行。

| 你改了什么            | 先验证什么                                | 适合的工具                                 |
| --------------------- | ----------------------------------------- | ------------------------------------------ |
| 契约原语或 `logic.ts` | 边界输入、往返转换和状态变化              | Vitest、`fast-check`                       |
| 服务或数据库查询      | 事务是否提交、可见范围、错误码和 SQL 次数 | `@effect/vitest`、PGlite、Fastify `inject` |
| 组件或布局            | 键盘和鼠标操作、不同尺寸下的显示效果      | Vitest Browser Mode、Chromium              |
| 管理台页面            | 从登录到实际操作，含失败提示和 403 页面   | Playwright                                 |
| 已有纯函数的测试      | 把判断条件改错后，测试能否发现            | Stryker、`@stryker-mutator/vitest-runner`  |

### 配对 Keylo OpenAPI 检查

运行 `pnpm test apps/admin/src/keylo/openapi.test.ts apps/admin/src/keylo/inbox-openapi.test.ts`，用本地 Keylo 规格中的操作和示例检查真实客户端。测试核对接口路径、请求内容、写操作的浏览器来源约定、防伪请求头、响应状态和解析结果。测试还模拟会话变更后的防伪令牌轮换。测试不访问网络或数据库。

默认读取同级 `Keylo/docs/design/keylo.openapi.json`。也可设置 `KEYLO_OPENAPI_FILE` 指向配对版本的本地文件。同级文件不存在且未设置变量时，测试标记为跳过。GitHub Actions 在适用单测的两个分片中下载工作流固定的 Keylo 提交规格，校验 SHA-256 后设置该变量。获取或摘要检查失败时验收失败。显式路径错误或规格格式错误时，测试失败。记录验收结果时须确认用例实际执行。

`info.version` 是 Keylo 产品接口版本，当前为 `1.10.0`。顶层 `openapi` 为 OpenAPI 规范版本，当前为 `3.1.0`。本阶段新增操作时保持产品接口版本固定，同步操作列表、路径和权限断言。配对测试必须读取包含这些操作的规格。

后端完成验收并推送后，选择已验收的 Keylo 提交。从该提交读取规格原始字节，计算 SHA-256。将提交和摘要同时写入 `.github/workflows/ci.yml` 的 `PAIRED_BACKEND_COMMIT` 和 `PAIRED_SPEC_SHA256`。在 Console 仓库根目录可按以下方式核对已推送的 `main` 并运行配对测试。

```bash
git -C ../Keylo fetch origin main
(
  set -e
  backend_commit=$(git -C ../Keylo rev-parse origin/main)
  spec_file=$(mktemp)
  trap 'rm -f "$spec_file"' EXIT
  git -C ../Keylo show "$backend_commit:docs/design/keylo.openapi.json" > "$spec_file"
  shasum -a 256 "$spec_file"
  KEYLO_OPENAPI_FILE="$spec_file" pnpm test apps/admin/src/keylo/openapi.test.ts apps/admin/src/keylo/dashboard-dictionary-health.test.ts apps/admin/src/keylo/dashboard-health.test.ts
)
```

若验收提交不是 `origin/main`，将 `backend_commit` 设为实际验收提交。记录完整提交标识和命令输出的摘要。核对测试确实执行后，再同步配对配置。

### 消息中心验收

消息中心配对测试核对个人会话接口、强 ETag、防伪请求头、操作 ID 和响应字段。浏览器组件测试覆盖筛选、分页、详情、权限变化和结果未知时的回执查询。

真实端到端测试使用已运行的本机产品服务和隔离测试数据库。准备组织管理员及成员测试账号，确保管理员可选择两个测试组织。测试通过页面发布公告，使用成员账号读取、标记已读和添加星标，刷新后核对结果，再检查组织切换和撤回。测试在后台保存 1647 和 320 像素截图。模拟用例单独检查冲突、未知结果、无管理权限、模块禁用和响应式布局。

```bash
test_output=$(mktemp -d)
KEYLO_OPENAPI_FILE=../Keylo/docs/design/keylo.openapi.json pnpm test apps/admin/src/keylo/inbox-openapi.test.ts
KEYLO_E2E_REAL=0 PLAYWRIGHT_CHANNEL=chromium pnpm --dir apps/admin exec playwright test -c playwright.keylo.config.ts --project=contract --grep 'inbox ' --output "$test_output/inbox-contract"
KEYLO_E2E_REAL=1 PLAYWRIGHT_CHANNEL=chromium pnpm --dir apps/admin exec playwright test -c playwright.keylo.config.ts --project=real --grep 'real inbox' --output "$test_output/inbox-real"
```

以上命令使用无头浏览器。真实测试需要按本文的本机测试身份配置准备环境。测试失败时先核对公告是否已撤回，避免遗留测试公告。

### 提交前检查

- `pnpm test` 跑根目录 Vitest 配置收集的全部单测。管理台浏览器和端到端测试需要[单独运行](#browser-mode-行为与布局回归)。
- `pnpm check` 先检查注册表、类型、lint、格式和未使用代码，再跑根单测。管理台类型检查、类型感知 lint 和 Knip 会等待 Paraglide 的消息文件生成完毕。
- `pnpm check:ci` 还会运行 `pnpm agent:check`、数据库 DDL 和 Cedar 校验。它不包含浏览器测试、变异测试或真实模型评估。主 CI 另用 PostgreSQL 18 和 Valkey 检查相关集成场景，并在普通 PR 和主分支推送时扫描新增提交。每周、发布、手动触发、扫描配置变更或无法确定提交范围时扫描完整历史。

如果怀疑某一步复用了旧结果，用 `pnpm exec vp run --dry-run --json check:graph` 查看每个任务的缓存状态。比如改了共享契约，`check:types` 和 `check:admin:types` 都应该重新检查。要排除缓存影响，可用 `pnpm exec vp run --no-cache check:graph` 强制重跑。配置了可选测试服务或启用了负载测试时，全量单测会自动禁用结果缓存。

### 修改数据库

Keylo 负责产品数据库迁移。按 Keylo 的迁移和部署说明在隔离测试库运行迁移，使用受限运行角色核对数据范围和授权。以下命令用于保留的参考服务。

CI 运行 `pnpm --filter @likanug-console/db db:check-migrations`，用 Drizzle Kit 的 `generate` 只读预演比对 Schema 与迁移快照，只有 `no_changes` 通过。它不连接目标库，也不能判断手写 SQL 是否已在生产执行。若有差异，运行 `pnpm --filter @likanug-console/db db:generate` 并审查 SQL 和快照，再用 `pnpm --filter @likanug-console/db db:check-ddl` 检查 DDL。

运行 `pnpm test libs/db/src`。每个派生工程都保留 [db.test.ts](../libs/db/src/db.test.ts)，用 PGlite 执行本项目的真实迁移文件，验证表和字段注释、时间精度、重复写入种子数据的结果，以及非特权账号下的租户隔离。涉及多连接或行锁时，还要[使用真实 PostgreSQL](#可选的真实服务)。

安装导入导出后，同一命令还会运行 [transfer-jobs.test.ts](../libs/db/src/transfer-jobs.test.ts)。它检查导入源文件的 ETag 或版本约束、错误报告索引，以及导出表是否已移除旧的范围字段。

## 可选的真实服务

看到 `skipped` 时，先运行 `pnpm verify <文件路径> --json`，看 `unitResults.skippedFiles` 和 `environmentHints`。提示列出测试源码引用的环境变量，跳过的实际原因以测试日志为准。若文件本身不在派生工程里，先用 `pnpm context` 确认对应模块是否安装。

**只使用隔离的临时服务。** 部分用例会写入并提交数据。为每个 PostgreSQL 测试库分别运行一次迁移，然后把相应测试变量指向这个库。下面以通用并发用例为例，假设 `LIKANUG_CONSOLE_TEST_POSTGRES_URL` 已在当前终端中指向一个新建的专用测试库，且账号有迁移权限。

```bash
DATABASE_MIGRATE_URL="${LIKANUG_CONSOLE_TEST_POSTGRES_URL:?请先指定独立测试库}" pnpm --filter @likanug-console/db db:migrate
```

测试变量可设置在进程环境或根目录的 `.env.test.local` 中。上面的命令读取终端变量。若使用单独的迁移账号，请把 `DATABASE_MIGRATE_URL` 设置为该账号连接同一测试库的地址。[变量前缀清单](../scripts/dev/test-env.ts)供 Vitest 加载环境、任务缓存和跳过提示共同使用。

注意 Vitest 还会读取根目录已有的 `.env`。即使当前终端没有导出测试变量，`pnpm test`、`pnpm verify --changed` 和 `pnpm check:ci` 也可能运行真实服务测试。先核对所有测试地址的主机、端口、数据库和 Redis 逻辑库。若旧配置指向日常开发服务，在当前进程显式指定隔离地址。不要为通过测试给日常开发库迁移或清库。

- **事务和缓存**用 `LIKANUG_CONSOLE_TEST_POSTGRES_URL` 验证事务、行锁和并发。通用缓存与认证用例分别用 `LIKANUG_CONSOLE_TEST_REDIS_URL` 和 `LIKANUG_CONSOLE_AUTH_TEST_REDIS_URL` 连接 Valkey。

- **AI 配额与流式请求**用 `LIKANUG_CONSOLE_AI_TEST_REDIS_URL` 验证配额脚本。流式 HTTP 测试默认使用 PGlite，配置 `LIKANUG_CONSOLE_AI_TEST_DATABASE_URL` 后会往指定的独立空库写入种子数据。其中的审批回滚故障注入要创建函数和触发器，请单独使用该测试库的所有者账号，保持应用账号无 DDL 权限。这组 HTTP 测试和负载测试还需要部门和导出模块。
- **AI 负载对照**用 `LIKANUG_CONSOLE_PILOT_LOAD=1` 启用。它使用本地模拟模型。请在同一台空闲机器上比较各场景的耗时和查询次数。

- **公告提案**使用已迁移的独立空库 `LIKANUG_CONSOLE_PROPOSAL_TEST_DATABASE_URL`。运行 `pnpm test apps/api/src/features/external-notices/service.test.ts apps/api/src/features/proposals/notice.test.ts`，通过两条 PostgreSQL 连接检查撤销与确认顺序、并发重试和业务审计。保留已提交的测试记录。浏览器交接用 `pnpm --filter @likanug-console/admin test:e2e e2e/external-notice.spec.ts`，该用例模拟管理端接口。

- **导出提案**的跨请求事务测试使用 `LIKANUG_CONSOLE_PROPOSAL_TEST_DATABASE_URL`。它还需要 AI 模块，运行结束后会保留已提交的记录。

- **审批执行器**同时需要 `LIKANUG_CONSOLE_TEST_APPROVAL_DATABASE_URL` 和 `LIKANUG_CONSOLE_TEST_APPROVAL_HATCHET_TOKEN`。准备独立测试库，并确认本机能连接令牌指向的 Hatchet 实例。

## 参考服务的生产组合与恢复演练

本节仅用于维护保留的 TypeScript 参考服务。当前 Keylo 产品通过 Rust 服务与 Console 静态资源交付。

在可销毁的隔离环境运行下列命令。状态、对象和部署脚本会建立临时 Docker 项目，真实业务验收会执行迁移、创建用户、签发会话和写入文件。请预留磁盘和 inode，切勿指向开发库或线上端点。

- 双后端行为测试需要 `LIKANUG_CONSOLE_TEST_POSTGRES_URL`、`LIKANUG_CONSOLE_TEST_REDIS_URL` 和 `LIKANUG_CONSOLE_AI_TEST_REDIS_URL`。按上文迁移后，执行 `pnpm test apps/api/src/infra/state.integration.test.ts apps/api/src/infra/captcha.layer.test.ts apps/api/src/infra/ai-quota.test.ts`。两个实例分别建连接，检查一次核销、限流、广播和任务领取锁。
- 会话始终使用 PostgreSQL 主库。保留上述通用测试变量，另将 `LIKANUG_CONSOLE_AUTH_TEST_POSTGRES_URL` 指向单独迁移的认证测试库，`LIKANUG_CONSOLE_AUTH_TEST_REDIS_URL` 指向独立的 Valkey 逻辑库。执行 `pnpm test apps/api/src/infra/session-store.test.ts apps/api/src/infra/auth-rate-limit.test.ts apps/api/src/http/plugins/auth.plugin.test.ts`，验证会话撤销、设备绑定、TOTP 轮换、跨实例限流，以及两种共享状态下登录和续期与撤销的竞争。
- [会话和 SSE 压测](../apps/api/src/http/plugins/session-load.test.ts)仅手动执行。在 `127.0.0.1` 准备启用 `pg_stat_statements`、已迁移且未运行种子的独立空库 `vl_session_bench`，用 `LIKANUG_CONSOLE_TEST_POSTGRES_URL` 指定该库。执行 `LIKANUG_CONSOLE_SESSION_BENCH=postgres pnpm test apps/api/src/http/plugins/session-load.test.ts`。改测 `redis` 时还需用 `LIKANUG_CONSOLE_AUTH_TEST_REDIS_URL` 指定本机独立的非零空逻辑库。用例创建 400 个合成账号，验证 500 和 2,000 条本地长连接的首轮复核。目标不满足条件时跳过，须核对实际执行结果。
- 执行 `pnpm state:check --seconds 60 --concurrency 16 --users 200` 注入数据库停机并核对恢复。用 `pnpm state:transfer:check` 验证冻结后的双向切换。运维工具的授权边界见[部署手册](../scripts/deploy/README.md)。
- [对象存储验证](../scripts/deploy/storage/README.md)涵盖断线、进程中止、低容量、版本、备份恢复、摘要和引用迁移。执行 `pnpm storage:check --full --migration --browser` 和 `pnpm storage:check --disk-only`。
- 按[开发引擎说明](../scripts/deploy/workflow/README.md)预取对应平台的 Embedded 资源。参考组合需先构建旧 API 镜像和独立的参考管理台镜像。默认产品管理台入口只访问 Keylo Rust API，不能用于旧 API 浏览器验收。验收默认使用下列镜像标签；亦可通过 `--api-image`、`--admin-image` 指定对应镜像（浏览器验收要求参考镜像标记）。完整模块项目运行下列四组命令。先加 `--plan` 可只校验配置。

```bash
docker build -t likanug-console-api:ci .
docker build -f apps/admin/Dockerfile --target reference-ci -t likanug-console-admin-reference:ci .
node scripts/deploy/verify.mjs --state redis --storage external --browser --offline
node scripts/deploy/verify.mjs --state redis --storage versitygw --split --browser --offline --recovery
node scripts/deploy/verify.mjs --state postgres --storage external --split --browser --offline
node scripts/deploy/verify.mjs --state postgres --storage versitygw --browser --offline --recovery
```

涉及镜像入口、依赖清单、部署脚本或真实恢复探针的 PR 自动运行完整隔离验收；普通业务界面或业务服务变更仍执行其既有适用检查，不增加无关冷恢复任务。手动验收和版本标签继续运行完整验证。

长稳试验请先在目标 Linux 确认空间预算，另开独立测试窗口。在上面任一条命令前添加 `LIKANUG_CONSOLE_DEPLOYMENT_SOAK_MINUTES=1440` 或 `4320`，会在同一隔离部署中每分钟最多运行一轮浏览器业务，逐轮记录整条链路的 P50/P95/P99 和最大耗时，出现首个错误即失败退出。每轮使用两个浏览器上下文，会创建测试账号、附件、审批与任务。将状态测试的 `--seconds` 设为 86400 或 259200，存储测试可用 `--hours 24` 或 `--hours 72`，按需要配合 `--prefill 1000000`。单项并发和回环网络的结果无法代替整机业务混合负载。还需在实际网络按业务比例播放登录、审批、文件与定时任务，观察时延分位数、错误率、资源余量、积压、恢复耗时、越权和重复结算。单独记录预期故障和人工复核。

## CI 分片与耗时控制

PR 的前端 Browser Mode / E2E 与后端单测分支独立并行，根单测使用两个独立 Runner 分片，每片保留真实数据库、状态后端及运行依赖。完整 suite 的文件覆盖必须一致；仅首片执行不需重复的全局检查。保留汇总 `check` 门禁并拒绝任何必要检查失败或取消。仅隔离修改浏览器/E2E 测试源码时采用严格范围快路径，未知或产品代码变更保持完整验证。实际证据和范围见 [CI 耗时审计](https://github.com/bruceblink/keylo-console/blob/8794ef3e2873efac833ef36a92db7ba4a639fe8f/docs/acceptance/ci-performance-plan.md)。

## Browser Mode 行为与布局回归

Keylo 接口模拟测试复用 `http://localhost:5173`。没有服务时，Playwright 只会在 5173 启动产品管理台，端口冲突时不会切换端口。模拟测试在独立浏览器上下文中拦截 API 请求。模拟结果不能证明 Rust 服务或数据库行为。

```bash
pnpm --filter @likanug-console/admin test:e2e:keylo
```

真实测试只连接已有管理台，默认地址为 `http://localhost:5173`。运行前须准备隔离的 Keylo 服务和数据库。禁止对真实用户库执行。仅在当前终端安全设置 `KEYLO_E2E_REAL=1` 和测试输入。`KEYLO_E2E_BASE_URL` 可指定本机地址。

安装测试需要未初始化的数据库。设置 `KEYLO_E2E_INSTALLATION_CREDENTIAL`、`KEYLO_E2E_ORGANIZATION`、`KEYLO_E2E_USERNAME` 和 `KEYLO_E2E_PASSWORD`。用户名必须以 `keylo-e2e-` 开头，后接 32 位小写十六进制字符。安装凭据必须与隔离 Keylo 服务的配置一致。

安装成功后，在 Keylo 仓库中运行下列忽略测试，准备第二个组织和 TOTP。`TEST_DATABASE_URL` 必须连接同一隔离数据库，库名须以 `keylo02_` 开头，后接 32 位小写十六进制字符。`KEYLO_E2E_USERNAME` 必须与刚安装的账号一致。`KEYLO_E2E_TOTP_SEED` 使用有效的 Base32 测试种子。`MFA_SECRET_KEY` 必须与该 Keylo 服务使用的密钥一致。多组织测试还需要 `KEYLO_E2E_CODE`，其值为该种子生成的当前六位验证码。不要将密钥、密码、验证码或连接信息写入仓库或日志。

先运行安装测试，再运行 Keylo 的准备测试，最后运行多组织测试。

```bash
KEYLO_E2E_REAL=1 pnpm --dir apps/admin exec playwright test -c playwright.keylo.config.ts --project=real --grep 'real installation and session'
```

在 Keylo 仓库根目录运行

```bash
cargo test --test real_keylo_console_browser_fixture prepare_keylo_console_browser_fixture -- --ignored --exact
```

回到 Console 仓库根目录，设置当前验证码后运行

```bash
KEYLO_E2E_REAL=1 pnpm --dir apps/admin exec playwright test -c playwright.keylo.config.ts --project=real --grep 'real multi-organization verification'
```

### 字典任务健康真实浏览器验收

使用本机 PostgreSQL 17 的专用空库。`TEST_DATABASE_URL` 必须连接 `127.0.0.1:55432`，库名为 `keylo04_` 加 32 位小写十六进制字符。地址不能带查询参数或片段。Keylo 服务必须使用同一隔离库和受限运行角色。先执行 Keylo 迁移并授予运行角色所需权限，步骤见 [Keylo 部署说明](https://github.com/bruceblink/Keylo/blob/main/docs/operations/DEPLOYMENT.md)。复用 5173 管理台，代理连接本机 2345 的 Keylo 服务。首次安装前 `/healthz` 应返回 200，`/readyz` 可以返回 `setup_incomplete`。

在当前终端安全设置 `KEYLO_E2E_INSTALLATION_CREDENTIAL`、`KEYLO_E2E_ORGANIZATION`、`KEYLO_E2E_USERNAME`、`KEYLO_E2E_PASSWORD`。安装凭据须与服务的 `KEYLO_INSTALLATION_CREDENTIAL` 或其文件配置一致。管理员用户名使用 `keylo-e2e-` 加 32 位小写十六进制字符。准备测试身份还需要 `KEYLO_E2E_PLATFORM_USERNAME`、`KEYLO_E2E_PLATFORM_PASSWORD`、`KEYLO_E2E_MEMBER_USERNAME`、`KEYLO_E2E_MEMBER_PASSWORD`、`KEYLO_E2E_MFA_USERNAME`、`KEYLO_E2E_MFA_PASSWORD` 和有效的 Base32 `KEYLO_E2E_TOTP_SEED`。三个用户名分别以 `platform-`、`member-`、`mfa-` 开头，后接 32 位小写十六进制字符。`MFA_SECRET_KEY` 须与服务配置一致。迁移身份通过 `TEST_DATABASE_URL` 连接该库，供测试准备身份和数据。凭据只放在受保护的进程环境中。

在 Console 仓库根目录运行首次安装。`--output` 指向本轮独立临时目录，避免覆盖其他测试输出。

```bash
test_output=$(mktemp -d)
export KEYLO_E2E_REAL=1
export KEYLO_E2E_DICTIONARY_HEALTH_READER=1
PLAYWRIGHT_CHANNEL=chromium pnpm --dir apps/admin exec playwright test -c playwright.keylo.config.ts --project=real --grep 'real installation and session' --output "$test_output/install"
```

安装成功后，在 Keylo 仓库根目录运行准备测试。它检查已安装管理员和隔离库，创建合成身份，向成员角色授予字典任务健康读取权限，并写入测试任务状态。`KEYLO_E2E_DICTIONARY_HEALTH_READER=1` 必须在准备和浏览器测试时保持设置。不要同时启用 `KEYLO_E2E_AUDIT_READER` 或 `KEYLO_E2E_LOGIN_READER`。

```bash
cargo test --locked --test real_keylo_console_business_fixture prepare_keylo_console_business_fixture -- --ignored --exact
```

回到 Console 仓库根目录，在同一终端运行真实页面测试。

```bash
PLAYWRIGHT_CHANNEL=chromium pnpm --dir apps/admin exec playwright test -c playwright.keylo.config.ts --project=real --grep 'real dictionary job health' --output "$test_output/d3"
```

核对测试实际执行，覆盖任务数据、周期、键盘操作、撤权清屏和恢复。准备失败时使用新的空库重新安装。测试结束后仅清理本轮创建的隔离库、角色和临时输出目录，保留已有服务及数据。

### D4 健康诊断真实浏览器验收

使用本节前述隔离库、受限运行角色、安装输入和测试身份。新建独立的空库，按前述步骤迁移并运行首次安装。Keylo 服务须未配置 Redis，以验证缓存未启用状态。设置 `KEYLO_E2E_KEYLO_DIR` 为 Keylo 仓库的绝对路径，供平台权限撤销和恢复测试调用。继续使用 5173 管理台和连接隔离库的 2345 服务。

准备测试身份前，在当前终端设置以下变量。成员健康读取场景不能与 `KEYLO_E2E_AUDIT_READER`、`KEYLO_E2E_LOGIN_READER` 或 `KEYLO_E2E_DICTIONARY_HEALTH_READER` 同时启用。平台审计读取可与成员健康读取同时启用。保留上述变量直到浏览器测试结束。

```bash
test_output=$(mktemp -d)
export KEYLO_E2E_REAL=1
export KEYLO_E2E_MEMBER_HEALTH_READER=1
export KEYLO_E2E_PLATFORM_AUDIT=1
unset KEYLO_E2E_AUDIT_READER KEYLO_E2E_LOGIN_READER KEYLO_E2E_DICTIONARY_HEALTH_READER
```

在 Keylo 仓库根目录准备测试身份，随后回到 Console 仓库根目录运行 D4 用例。

```bash
cargo test --locked --test real_keylo_console_business_fixture prepare_keylo_console_business_fixture -- --ignored --exact
```

```bash
PLAYWRIGHT_CHANNEL=chromium pnpm --dir apps/admin exec playwright test -c playwright.keylo.config.ts --project=real --grep 'real D4' --output "$test_output/d4"
```

核对组织成员启用率、平台数据库和缓存状态、不可用指标、窄屏布局及成员权限撤销后的清屏与恢复。撤销 `platform.audit.read` 后，仍有 `platform.login_statistics.read` 的账号可以独立读取登录统计，平台审计和健康诊断须拒绝访问。平台权限撤销和恢复用例另用 `--grep 'real dashboard platform permission revocation'` 运行，保持平台测试变量与 Keylo 路径设置。测试结束后核对权限已恢复，仅清理本轮创建的隔离资源。

```bash
PLAYWRIGHT_CHANNEL=chromium pnpm --dir apps/admin exec playwright test -c playwright.keylo.config.ts --project=real --grep 'real dashboard platform permission revocation' --output "$test_output/platform-revocation"
```

### 06.1 全局账号真实浏览器验收

使用 D4 的独立 PostgreSQL 测试库、受限运行角色和合成测试身份。继续使用 5173
管理台及连接该库的 2345 服务。准备身份和运行测试时设置以下变量，并保留 D4 的
安装输入、平台账号和管理员账号变量。不要同时启用平台审计或其他专用读取场景。

```bash
export KEYLO_E2E_REAL=1
export KEYLO_E2E_PLATFORM_ACCOUNTS=1
export KEYLO_E2E_KEYLO_DIR=/path/to/Keylo
unset KEYLO_E2E_PLATFORM_AUDIT KEYLO_E2E_AUDIT_READER KEYLO_E2E_LOGIN_READER
unset KEYLO_E2E_DICTIONARY_HEALTH_READER KEYLO_E2E_MEMBER_HEALTH_READER
```

首次安装后，在 Keylo 仓库运行准备测试。测试通过后在 Console 仓库运行浏览器用例。
测试通过专用入口撤销并恢复 `platform.accounts.read`。测试结束后核对权限已恢复。

```bash
cargo test --locked --test real_keylo_console_business_fixture prepare_keylo_console_business_fixture -- --ignored --exact
PLAYWRIGHT_CHANNEL=chromium pnpm --dir apps/admin exec playwright test -c playwright.keylo.config.ts --project=real --grep 'real platform accounts' --output "$test_output/accounts"
```

检查账号列表、搜索、只读详情、键盘操作和组织管理员的访问限制。核对同一会话撤权后
返回 403、旧详情消失，以及恢复权限并刷新会话后可重新读取。截图保存在本轮独立输出目录，
用于核对桌面和 320 像素布局。仅使用合成数据。完成后仅清理本轮隔离资源。

全局账号启停另用 `real platform account status` 用例。沿用上述隔离库与
`KEYLO_E2E_PLATFORM_ACCOUNTS=1`，并保留准备阶段生成的普通成员账号变量。
平台管理员在页面停用并重新启用该合成成员。用例核对旧会话失效、新登录、
操作回执和平台审计。失败时尝试恢复该成员的原状态，随后清理隔离资源。

```bash
PLAYWRIGHT_CHANNEL=chromium pnpm --dir apps/admin exec playwright test -c playwright.keylo.config.ts --project=real --grep 'real platform account status' --output "$test_output/account-status"
```

### 06.1 组织成员详情真实浏览器验收

复用 D4 的隔离数据库、受限运行角色、安装输入和测试身份。使用仅有
`organization.members.read` 的成员账号检查详情。测试管理员须能访问当前组织和另一组织。
已有 D4 测试身份时可直接运行浏览器用例。新建测试库时，先按 D4 步骤准备身份。
继续使用已有的 5173 管理台和连接隔离库的 2345 服务。

在运行浏览器测试的终端保留 D4 的测试身份变量，并设置以下选项。成员读取场景须互斥。

```bash
export KEYLO_E2E_REAL=1
export KEYLO_E2E_MEMBER_HEALTH_READER=1
unset KEYLO_E2E_AUDIT_READER KEYLO_E2E_LOGIN_READER KEYLO_E2E_DICTIONARY_HEALTH_READER
PLAYWRIGHT_CHANNEL=chromium pnpm --dir apps/admin exec playwright test -c playwright.keylo.config.ts --project=real --grep 'real organization member detail and permission recovery' --output "$test_output/member-detail"
```

核对成员详情的四个字段与列表一致，跨组织读取返回 404。撤销成员角色后，详情读取
返回 403，页面清除旧数据。恢复角色并刷新会话后可再次查看。测试同时检查键盘焦点、
320 像素布局并保存桌面和手机截图。测试结束后核对角色已恢复，仅清理本轮隔离资源。

### 06.1 组织角色详情和关联成员真实浏览器验收

复用上述隔离数据库、受限运行角色和合成测试身份。管理员须能访问两个组织。
目标成员须只绑定普通成员角色。该角色在目标组织中只能关联这一名测试成员。
成员账号用于核对权限不足时页面不读取角色及成员数据，接口返回 403。
继续使用已有的 5173 管理台和连接隔离库的 2345 服务。

```bash
export KEYLO_E2E_REAL=1
export KEYLO_E2E_MEMBER_HEALTH_READER=1
unset KEYLO_E2E_AUDIT_READER KEYLO_E2E_LOGIN_READER KEYLO_E2E_DICTIONARY_HEALTH_READER
PLAYWRIGHT_CHANNEL=chromium pnpm --dir apps/admin exec playwright test -c playwright.keylo.config.ts --project=real --grep 'real organization role detail' --output "$test_output/role-detail"
```

用例打开普通成员角色详情，核对键盘焦点、桌面和 320 像素布局。进入关联成员列表后，
通过成员角色编辑器移除测试成员的角色。用例等待关联成员接口返回，再核对空状态和
成功提示。清除筛选后恢复角色，再次打开列表核对恢复结果。测试结束时核对原角色绑定。
异常退出时也尝试恢复。若绑定已被其他操作修改，测试停止恢复并报告失败。
截图保存在输出目录，文件名为 `role-detail-desktop.png`、`role-detail-320.png`、
`role-members-desktop.png` 和 `role-members-320.png`。

### 06.1 本组织自定义角色分配真实浏览器验收

使用相同的隔离数据库和 `KEYLO_E2E_MEMBER_HEALTH_READER=1` 准备数据。准备脚本仅增加
未绑定的“参数查看员”角色，权限为 `organization.parameters.read`。
普通成员原有角色只保留成员读取权限。用例使用管理员分配和撤销该角色，同时用普通成员
的原会话检查参数读取权限。测试核对关联成员、撤销后的空列表和角色仍可见，并恢复原绑定。
恢复前如发现其他角色变更，测试停止并报告。截图保存桌面和 320 像素的角色详情及关联成员。

```bash
export KEYLO_E2E_REAL=1
export KEYLO_E2E_MEMBER_HEALTH_READER=1
unset KEYLO_E2E_AUDIT_READER KEYLO_E2E_LOGIN_READER KEYLO_E2E_DICTIONARY_HEALTH_READER
PLAYWRIGHT_CHANNEL=chromium pnpm --dir apps/admin exec playwright test -c playwright.keylo.config.ts --project=real --grep 'real owned organization role' --output "$test_output/owned-role"
```

### 06.1 组织角色创建真实浏览器验收

使用上节的隔离数据库、受限运行角色和合成管理员、普通成员账号。准备测试数据时保持
`KEYLO_E2E_MEMBER_HEALTH_READER=1`，无需预先创建自定义角色。用例创建唯一名称的角色，
核对角色权限、归属、创建审计和空的关联成员列表。随后授予并撤销角色，使用普通成员
原会话检查参数接口依次返回 403、200、403。测试结束时核对并恢复原成员绑定。
自定义角色及审计保留在本轮隔离库，清理由隔离环境脚本执行。测试保存桌面和 320 像素截图。

```bash
export KEYLO_E2E_REAL=1
export KEYLO_E2E_MEMBER_HEALTH_READER=1
unset KEYLO_E2E_AUDIT_READER KEYLO_E2E_LOGIN_READER KEYLO_E2E_DICTIONARY_HEALTH_READER
PLAYWRIGHT_CHANNEL=chromium pnpm --dir apps/admin exec playwright test -c playwright.keylo.config.ts --project=real --grep 'real organization role creation' --output "$test_output/role-create"
```

模拟请求用例同时检查名称冲突、权限限制、键盘焦点和结果未知时只查询原操作回执。

### 06.1 本组织自定义角色编辑真实浏览器验收

使用相同的隔离数据库、受限运行角色和合成账号。准备数据时保持
`KEYLO_E2E_MEMBER_HEALTH_READER=1`。用例创建参数查看角色，将角色绑定到普通成员，
再编辑为字典查看角色。测试使用普通成员原会话核对参数接口从 403 变为 200，再变为 403，
并核对 `role.replace` 审计和直接关联成员数。测试结束后恢复原成员绑定。若发现其他操作
修改了绑定，测试停止恢复并报告。新角色和审计保留在隔离库，由隔离环境脚本清理。
测试保存 1647 和 320 像素的角色编辑及成员列表截图，并检查列表宽度、列分隔线和页面溢出。

```bash
export KEYLO_E2E_REAL=1
export KEYLO_E2E_MEMBER_HEALTH_READER=1
unset KEYLO_E2E_AUDIT_READER KEYLO_E2E_LOGIN_READER KEYLO_E2E_DICTIONARY_HEALTH_READER
PLAYWRIGHT_CHANNEL=chromium pnpm --dir apps/admin exec playwright test -c playwright.keylo.config.ts --project=real --grep 'real organization role editing' --output "$test_output/role-edit"
```

模拟请求用例检查取消、变更核对、权限不足、版本冲突后的重新核对，以及结果未知时只查询原操作回执。

### 06.1 本组织自定义角色启停验收

使用隔离数据库、受限运行角色和合成账号。启用 `KEYLO_E2E_MEMBER_HEALTH_READER=1`，
用例创建参数查看角色，绑定到普通成员，并使用该成员的原会话核对参数接口依次返回
403、200、403、200、403。用例核对启停操作回执和审计，最后恢复原成员绑定。
若绑定已被其他操作修改，用例停止恢复并报告。角色和审计保留在隔离库，由隔离环境脚本清理。
测试在后台运行，保存 1647 和 320 像素的确认弹窗截图。模拟请求用例覆盖权限限制、取消、
版本冲突后重新核对以及结果未知时只查询原操作回执。

```bash
export KEYLO_E2E_REAL=1
export KEYLO_E2E_MEMBER_HEALTH_READER=1
unset KEYLO_E2E_AUDIT_READER KEYLO_E2E_LOGIN_READER KEYLO_E2E_DICTIONARY_HEALTH_READER
PLAYWRIGHT_CHANNEL=chromium pnpm --dir apps/admin exec playwright test -c playwright.keylo.config.ts --project=real --grep 'real organization role status' --output "$test_output/role-status"
```

### 06.1 组织部门真实浏览器验收

复用隔离数据库、受限运行角色和合成测试身份。管理员需要部门读写和审计读取权限，
普通成员不得有部门读取权限。使用已有的 5173 管理台和连接隔离库的 2345 服务。
测试创建唯一编码的上级和下级部门，检查停用限制，调整下级归属，再停用和启用上级。
测试核对各操作的审计与回执，并检查普通成员收到 403。合成部门保留在隔离库中供核查。
测试在后台保存 1647 和 320 像素截图。

```bash
export KEYLO_E2E_REAL=1
unset KEYLO_E2E_AUDIT_READER KEYLO_E2E_LOGIN_READER KEYLO_E2E_DICTIONARY_HEALTH_READER KEYLO_E2E_MEMBER_HEALTH_READER
PLAYWRIGHT_CHANNEL=chromium pnpm --dir apps/admin exec playwright test -c playwright.keylo.config.ts --project=real --grep 'real organization departments' --output "$test_output/departments"
```

模拟请求用例覆盖部门搜索、分页、层级导航、编辑冲突后的重新读取、权限撤销、
状态确认、二次验证和结果未知时查询原回执。使用同一 5173 服务在后台运行。

```bash
PLAYWRIGHT_CHANNEL=chromium pnpm --dir apps/admin exec playwright test -c playwright.keylo.config.ts --project=contract --grep department --output "$test_output/department-contract"
```

### 06.1 个人资料真实浏览器验收

使用隔离数据库、受限运行角色和合成账号。测试在现有 5173 管理台修改管理员显示名称，
检查刷新、切换组织和重新登录后仍显示该名称。普通成员读取自己的资料，不能查询管理员回执。
最后恢复默认名称。测试检查 1647 和 320 像素布局并在后台保存截图。
模拟请求测试覆盖冲突后重新读取、二次验证和结果未知时查询原回执。

```bash
export KEYLO_E2E_REAL=1
unset KEYLO_E2E_AUDIT_READER KEYLO_E2E_LOGIN_READER KEYLO_E2E_DICTIONARY_HEALTH_READER KEYLO_E2E_MEMBER_HEALTH_READER
PLAYWRIGHT_CHANNEL=chromium pnpm --dir apps/admin exec playwright test -c playwright.keylo.config.ts --project=real --grep 'real personal profile' --output "$test_output/personal-profile"
KEYLO_E2E_REAL=0 PLAYWRIGHT_CHANNEL=chromium pnpm --dir apps/admin exec playwright test -c playwright.keylo.config.ts --project=contract --grep 'personal profile' --output "$test_output/personal-profile-contract"
```

真实测试不随默认命令执行。产品代理配置可用 `pnpm test:dev-config` 检查。当前验收使用已有的 5173 产品服务。不要将旧测试的 `E2E_BASE_URL` 指向产品管理台。

首次运行或升级 Playwright 后，先安装匹配的 Chromium。Browser Mode 用于独立的组件测试。完整端到端命令还会运行旧 TypeScript 管理台回归，使用参考配置和 4173。需要当前单一产品服务时，运行上面的 `test:e2e:keylo`。

```bash
pnpm --filter @likanug-console/admin test:browser:install
pnpm --filter @likanug-console/admin test:browser
PLAYWRIGHT_CHANNEL=chromium pnpm --filter @likanug-console/admin test:e2e
```

**旧测试登录准备失败时先检查 `E2E_BASE_URL`。** 默认情况下，Playwright 在 `http://localhost:4173` 启动参考管理台。端口被占用时启动失败。`installMockApi` 会模拟后端响应，权限、持久化和异步执行还要靠服务测试验证。设置 `E2E_BASE_URL` 后，原测试直接访问指定的旧管理台，跳过自动启动。部分依赖模拟数据的用例也会跳过。

安装脚本用 `--no-shell` 下载完整浏览器，因此端到端命令指定 `PLAYWRIGHT_CHANNEL=chromium`。若需要默认的 headless shell，可运行 `pnpm --filter @likanug-console/admin exec playwright install chromium`。

组件用例与源码放在同一目录，文件名用 `*.browser.test.{ts,tsx}`。按角色和可访问名称定位元素，以用户可观察行为、语义、可操作性、实际布局和可访问性为断言。失败时打开 `apps/admin/.vitest/index.html` 查看报告和 Trace。不将与功能无关、对浏览器与系统字体敏感的全像素截图作为普通 CI 门禁。真实品牌、视觉设计和响应式场景仍需人工或专门的有意义视觉验收，记录精确版本、环境与证据；新增像素基线前须说明独立验收目标、固定渲染环境及维护成本。

## 怎样判断回归测试有效

- **异步任务**先确定故障发生时哪些数据已提交，再重试同一个任务，核对结果和副作用次数。若只用队列替身，注明测到了任务入队还是执行完成。
- **请求被拒绝**时同时检查确切的 HTTP 状态码、业务错误码和持久化结果。例如登录失败后核对会话数、失败计数和待验证凭证。仅检查 `>= 400` 会把服务器异常也当成通过。
- **按操作验证数据范围**时，用同一账号分别授予全员读取和本人修改，确认列表、总数、单条详情与批量写入各自符合对应权限。再取消单项覆盖、移除最后一份授权，分别核对恢复默认和空集。涉及多项必要权限时，还要检查交集只剩本人以及缺少归属字段的情况。
- **权限发生变化**时，先写入数据，再撤权、停用角色、软删部门或收紧脱敏规则。重新读取业务接口和审计记录，确认旧数据也遵守新权限。
- **第三方接口**保留小范围的真实 SDK 测试。用 `@aws-sdk/client-s3` 对照非空上传的签名参数，验证模型 SDK 在 `onAbort` 后如何结算用量。配置通过校验后还要能让 Fastify `ready()` 成功。表格解析覆盖业务允许的最大行列数及刚超限的情况。

## Property Test（`fast-check`）

把 `*.property.test.ts` 放在被测代码旁边。优先验证能用一句话说明的性质。例如，游标编码再解码应得到原值，状态变更应与 `*_TRANSITIONS` 逐项一致，PATCH 结果不应包含白名单以外的字段。用另一份相同的实现计算期望值，会把同一个错误复制进测试。

v5 使用 `import * as fc from 'fast-check'`。同步和异步判断都用 `fc.property`，测试中要等待 `await fc.assert(...)` 完成。

## 增量变异测试（Stryker）

想知道某个判断条件写反后，现有测试能否发现，可以先预览变异范围，再运行对应命令。

```bash
pnpm mutation --dry-run
pnpm mutation
pnpm mutation --since origin/main
pnpm mutation --files apps/api/src/features/users/logic.ts
pnpm mutation:all
```

`pnpm mutation` 默认只处理相对 HEAD 改过的目标文件。`--since` 指定比较基线，`--files` 限定文件，`mutation:all` 运行全部目标。打开 `reports/mutation.html`，优先检查标为 **Survived** 的变更。若变更确实不影响行为，在对应测试或 `logic.ts` 说明原因，保留全局规则。机器报告与增量记录分别是 `reports/mutation.json` 和 `reports/stryker-incremental.json`。

维护范围时同时更新 `stryker.config.mjs` 和 `scripts/codegen/mutation.ts` 的 `MUTABLE_PATTERNS`。当前包括 `apps/api/src/features/**/logic.ts`、`apps/api/src/shared/scope-plan.ts` 和 `libs/contract/src/core/**/*.ts`。Stryker 10.2 已支持 TypeScript 7，默认读取根目录的 `tsconfig.json`。

## 可选的本地初始化对照

如果多份服务测试都花了很长时间初始化 PGlite，可以用同一组文件比较两次运行。第一条命令记录原始开销，第二条尝试复用迁移后的空库快照。

```bash
node scripts/dev/pglite-trial.ts --baseline apps/api/src/infra/db.layer.test.ts apps/api/src/infra/session-store.test.ts
node scripts/dev/pglite-trial.ts apps/api/src/infra/db.layer.test.ts apps/api/src/infra/session-store.test.ts
```

至少两份文件直接调用标准 PGlite 夹具时才会生成快照。每份测试仍恢复到独立数据库，退出时清理快照。要单独比较管理台消息编译开销，保持其他参数不变，再加 `--lazy-messages`，让 Vite 在第一次解析消息导入时才编译。这个试验不改变常规测试的初始化方式。

## 本地导出 Smoke（已安装导出模块）

先运行 `pnpm build:transfers` 和 `pnpm test:transfers`。API 与 Worker 同步配置 `LIKANUG_CONSOLE_TRANSFER_BUDGET`，示例见 `.env.example`。安全预算分别限制输入、输出、解压、临时文件、列、单元格、单条记录及字段字节。可选 `quotas` 按 `imports`、`users`、`dicts`、`params`、`audit_logs`、`login_logs` 设置业务行数。文件任务的槽位成本为 `slotCost`，每个工作流的并发上限为 `maxRuns`。不同工作流的同名分组不共享一个总额度。

真实联调用一次性 PostgreSQL 18、Hatchet Lite 和独立 S3 测试服务。仅连接独立库，在执行迁移后设置 `LIKANUG_CONSOLE_TEST_TRANSFER_DATABASE_URL`、`LIKANUG_CONSOLE_TEST_TRANSFER_HATCHET_TOKEN` 和 `LIKANUG_CONSOLE_TEST_TRANSFER_S3`。对象存储的临时凭据见 [storage-stream.test.ts](../apps/api/src/infra/storage-stream.test.ts)。本机 Hatchet 的 gRPC 连接需绕开代理。脚本使用独立命名空间和存储桶，保留已提交的样本供复核。

```bash
pnpm test apps/api/src/infra/storage-stream.test.ts apps/api/src/features/exports/transfer.integration.test.ts --maxWorkers=1
```

默认检查 513 行，并在同一 Node 进程创建两个独立 SDK Worker 和连接池。另可设置 `LIKANUG_CONSOLE_TEST_TRANSFER_ROWS=100000` 或 `1000000`。百万行字典样本的 CSV 大于 64 MiB，单独的成功样本使用 128 MiB 输出、768 MiB 展开和 1 GiB 临时文件预算。分别检查预算拒绝、摘要回读、重复调度、模拟已结束调度后的接管和上传后取消。跨主机断网、容器组扩缩容及生产连接池余量仍要在交付环境单独验证。

混合调度测试用同一个导出测试文件，设置 `LIKANUG_CONSOLE_TEST_TRANSFER_MIXED=1`，保留默认 513 行和文件权重 4。两个 SDK Worker 在同一个进程，各有 4 槽。并发创建 50 个 CSV、50 个 XLSX 和 20 个执行数据库探测的普通任务，分别记录等待及完成分位数。每 20 ms 获取一次进程 RSS 和两个 PostgreSQL 池的即时占用与等待数量。

独立进程故障测试会巡检整个库。请在一次性 PostgreSQL 实例中创建名为 `xferfault` 的专用库，应用迁移后将 `LIKANUG_CONSOLE_TEST_FAULT_DATABASE_URL` 指向它。测试在连接前会核对库名。断连场景要求 `HATCHET_CLIENT_HOST_PORT` 指向本机 Hatchet gRPC 端口，只中断测试进程的本地连接。该用例会强杀或暂停自己启动的进程，使用独立命名空间，检查接管、旧执行恢复、超时、取消、排空、重复发布及对象回收。

导入多进程用例为 `apps/api/src/features/imports/worker-fault.integration.test.ts`。使用相同的隔离服务、专用故障测试库与独立命名空间，核对逐行提交之间强杀接管、中途撤权和检查点。测试只修改本轮创建的合成身份。

用户导入实测另设专用库 `LIKANUG_CONSOLE_TEST_IMPORT_DATABASE_URL`。默认 100 行和显式指定的 1,000 行用例会真实创建合成账号及密码凭据，检查报告内容、大小与摘要。10 万和百万行用例只预检并取消。不要指向开发或生产数据库。避免将大样本和 AI 提案事务测试放在同一库。

```bash
pnpm test apps/api/src/features/exports/worker-fault.integration.test.ts apps/api/src/features/imports/worker-fault.integration.test.ts --maxWorkers=1
LIKANUG_CONSOLE_TEST_IMPORT_ROWS=100 pnpm test apps/api/src/features/imports/transfer.integration.test.ts --maxWorkers=1
```

要验证从发起任务到下载文件的完整流程，先运行 `pnpm run setup --workflows` 并启动 API 和 Worker。在另一个终端中设置 `SMOKE_ADMIN_PASSWORD`，必要时用 `SMOKE_ADMIN_USERNAME` 更换默认的 `admin` 测试账号，然后运行以下命令。

```bash
node --env-file=.env scripts/dev/smoke-export.ts
```

脚本会创建字典导出任务，等待成功后下载 CSV，核对资源 ID、UTF-8 BOM 和表头。看到「字典导出 … 已完成」及行数、字节数，说明这次导出和下载都通过了。
