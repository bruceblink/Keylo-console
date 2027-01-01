# 测试指南

Keylo Console 是纯前端项目。默认单测、浏览器测试和端到端 mock 测试都不启动 Keylo 或数据库，也不访问外部服务。

## 本地验证

Node.js 24 LTS（24.11.0 或更高版本）和 pnpm 12.30.1 下，在仓库根目录运行：

```bash
pnpm install --frozen-lockfile
pnpm check:static
pnpm knip
pnpm test
pnpm test:dev-config
pnpm build
```

`pnpm check:static` 运行类型检查、lint 和格式检查。`pnpm test` 运行管理端与共享前端类型的 Node 单测。
`pnpm knip` 先生成翻译模块，再检查未使用的依赖和导出。命令参数会传给 Knip。

真实 Spring OIDC 浏览器测试需要 JDK 21 或更高版本。将 `java` 加入 PATH，
并通过 `KEYLO_E2E_SPRING_JAR` 指定 Spring 可执行包。测试需要本机 Keylo、
Console 同源代理和独立合成账号。客户端回调须与测试客户端的
`http://127.0.0.1:58304/login/oauth2/code/keylo` 完全一致。
机密客户端使用单独生成的密钥。公共客户端不使用密钥。常规测试不需要 JDK。
本地暂存内容扫描需要 PATH 中的 Gitleaks。CI 使用 8.30.1，运行 `pnpm check:secrets`
可检查暂存内容。本地未安装时，该命令会提示并跳过扫描。

## 浏览器 mock 测试

首次运行前安装 Chromium：

```bash
pnpm --filter @likanug-console/admin exec playwright install --with-deps --no-shell chromium
```

Browser Mode 运行组件交互测试；Playwright `test:e2e` 使用路由 mock 与固定 Keylo OpenAPI，覆盖登录、组织范围和字典任务等浏览器流程：

```bash
pnpm test:browser
pnpm test:e2e
```

常规端到端测试（包括 mock 与真实服务联调）统一使用后台无头 Chromium。
不需要打开可见浏览器窗口；真实服务测试仍需独立的 Keylo 环境和合成测试数据。
无头测试不代替需要人工审阅的视觉验收。

本人邮箱真实测试需要独立的空 Keylo 数据库、启用的本机 SMTP 和 Mailpit。使用
`KEYLO_E2E_REAL=1`、`KEYLO_E2E_ACCOUNT_EMAIL=1`、`KEYLO_E2E_BASE_URL` 和
`KEYLO_E2E_SMTP_API_URL`，并从安全来源提供安装凭据和合成账号配置。
测试通过 Mailpit 本机 API 在内存中读取邮件链接，验证绑定、密码重置、旧会话失效、
双因素登录和离线恢复码换绑。测试环境使用自签名 HTTPS 时，可通过
`KEYLO_E2E_TLS_SPKI` 指定测试证书公钥的 Base64 SHA-256 摘要。
测试只允许本机地址，不保存邮件、密码、验证码或恢复码。该测试会完成安装并修改合成账号，
须为其单独准备环境。运行命令如下。

```bash
pnpm --filter @likanug-console/admin exec playwright test -c playwright.keylo.config.ts --project=real --grep 'real email binding'
```

Playwright contract 项目从 `KEYLO_OPENAPI_FILE` 指定的文件读取配对规格。未设置时，测试可使用相邻的 Keylo 工作目录。CI 根据[配对清单](../.github/keylo-openapi-pair.json)中的固定提交下载 OpenAPI，并核对摘要、版本和唯一操作数。

在仓库根目录校验相邻 Keylo 工作目录中的文件。

```bash
python3 -B scripts/ci/release_image.py verify-openapi --spec ../Keylo/docs/design/keylo.openapi.json
```

校验同时检查操作标识的唯一性及已实现操作列表。工作目录的文件须与配对清单一致。校验失败时核对 Keylo 提交和文件变更，再运行接口测试。

## CI 检查范围

PR 和 main 根据变更路径选择检查。产品改动运行静态检查、单测和生产构建。浏览器测试仅在 PR 运行。
PR 的产品界面改动还运行浏览器组件和端到端测试。仅修改单测或浏览器组件测试时运行对应的适用测试。
PR 的 `keylo-e2e` 改动运行生产构建和端到端测试。main 仅修改浏览器组件或模拟端到端测试时运行静态检查和历史扫描。
仅修改真实服务入口或 `real-platform-*`、`real-business-*` 专项时运行静态检查和历史扫描。
真实组织测试辅助文件和视口配置也供模拟测试使用，其改动仍运行适用的模拟测试。
开发代理、Vite、工具链和 CI 改动会运行开发代理配置测试。无法识别路径或无法比较版本时，CI 保留该事件的全部检查。
纯 Markdown 变更不触发 CI。定时任务只扫描完整 Git 历史。
标签和手动运行执行完整的非浏览器检查，包括静态检查、单测、开发配置、发布输入验证和生产构建。
浏览器组件和端到端测试仅在适用的 PR 运行。标签 CI 额外保存站点和许可清单，供镜像构建复用。

正式版本须先在本地用同一生产构建完成无头浏览器验收。安装 Chromium 后运行以下命令。

```bash
KEYLO_BUILD_LICENSES=1 pnpm --dir apps/admin exec vp build
pnpm test:browser
KEYLO_E2E_STATIC_PREVIEW=1 pnpm test:e2e
```

CI 的端到端测试通过 `KEYLO_E2E_STATIC_PREVIEW=1` 在 `127.0.0.1:4173` 预览已构建的文件，
并拒绝复用已有服务。专用预览不代理 API，普通预览保留代理。本地默认仍使用 `localhost:5173` 的开发服务。
真实服务测试继续使用指定的同源地址。

## Docker 镜像检查

使用 Node 测试上游来源校验和 Vite 许可构建开关，使用 Python 测试镜像发布输入及摘要检查。

```bash
node --test scripts/docker/nginx/validate-origin.test.mjs scripts/dev/keylo-vite-config.test.ts
python3 -B -m unittest discover -s scripts/ci -p 'test_*.py'
```

源码构建目标为 `runner`。发布目标 `release` 使用已验证的 `dist/` 和 `DEPENDENCY-LICENSES.md`，不重新编译。
镜像验收须分别检查 linux/amd64 和 linux/arm64 的健康检查、非 root 运行、许可文件、深链、静态文件 404、API 转发和安全头。
使用隔离网络和合成 Keylo 服务验证同源请求。未配置 `KEYLO_API_ORIGIN` 时，API 路径应返回 404。

## 正式离线发行验收

`release.yml` 将两个架构的归档、镜像元数据和校验清单保存为 Actions 产物，再核对
GHCR 镜像标签和签名。Actions 产物并不是 GitHub Release 附件。发布负责人须在取得
本次发布授权后完成单独交付，不能仅凭工作流成功即认定发行完成。

1. 核对正式标签、对应 push CI 的准确提交、成功的镜像发布运行及镜像签名。
   从该运行下载 `keylo-console-<version>-images` 产物至新目录。以下以已发布的 1.0.1 为例。
2. 核对产物只包含以下四个文件，并逐一核对 `SHA256SUMS` 中三个被校验文件。
   - `keylo-console-1.0.1-linux-amd64.docker.tar.gz`
   - `keylo-console-1.0.1-linux-arm64.docker.tar.gz`
   - `image-metadata.json`
   - `SHA256SUMS`
3. 由有权发布的维护者将经过校验的原始四个文件附加到对应 GitHub Release。
   不覆盖既有标签或同名资产。若已有不同内容的资产，停止并核查发布记录。
4. 从新的空目录按[部署指南](deployment.md#下载与校验)实际下载四个 Release 文件。
   核对实际标签、版本、提交、平台镜像摘要和 Keylo 配对信息。新格式还须核对来源、固定提交、OpenAPI 版本、操作数和 SHA-256。
   比较下载的校验清单与 Actions 原文件，并执行完整 SHA-256 校验。
5. 在没有 GHCR 登录凭据的隔离 Docker 环境按架构导入下载的镜像。核对本地镜像
   架构、版本与源码提交，检查健康状态、深链、许可文件和同源代理。
   不使用测试前已存在的镜像替代实际下载归档。镜像签名与归档字节校验分别记录。
6. 核对 GitHub Release 已正式公开，分别记录标签、运行 ID、四个资产、下载摘要和
   实际测试结果。两个架构的真实运行范围各自说明。未发布、附件缺失、摘要不匹配
   或导入失败时不得宣称离线发行完成。

## 联调边界

这些命令不代表真实 Keylo 服务联调。真实服务集成测试可以另行安排。本地前端验收无需 PostgreSQL、容器或服务凭据。

### 合成验收流程索引

真实服务测试只在隔离的本机 Keylo、Console 同源代理和合成数据库中运行。
按各用例要求准备账号、组织、权限和验证器。只向测试进程提供凭据。
每次需要空库的用例使用新的空库。部分用例会停用资源或撤销权限，执行前核对范围。
以下源文件位于 `apps/admin/keylo-e2e/`。运行时使用 `KEYLO_E2E_REAL=1`，
并用 `--grep` 精确选择用例。需要额外开关的用例见下方各节。

| 流程                           | 测试源文件                                                                 |
| :----------------------------- | :------------------------------------------------------------------------- |
| 首次安装、验证器登录           | `real-installation-mfa.ts`                                                 |
| 组织应用创建、停用和 OIDC 登录 | `real-application-lifecycle.ts`、`real-application-oidc.ts`                |
| 组织成员、角色授权和撤权       | `real-org-cases.ts`、`real-owned-roles.ts`、`real-role-editing.ts`         |
| 全新安装后的角色权限行内编辑   | `real-installation-role-permissions.ts`                                    |
| 平台账号和身份源管理           | `real-platform-accounts.ts`、`real-platform-identity-source-management.ts` |
| 信任域、签发策略和工作负载身份 | `real-platform-creation.ts`、`real-platform-workload-creation.ts`          |
| 登录后 OIDC 同意与双因素验证   | `oidc-mfa.e2e.ts`                                                          |

真实外部身份登录另需上游身份服务的独立客户端凭据和精确回调。
平台身份源的合成创建用例不访问外部发行者，不能证明真实外部登录成功。

### P0 字典任务、审计和公告归档审批真实验收

使用独立空 PostgreSQL 数据库及配对 Keylo、Console 同源服务。完成真实首次安装后，
以 Keylo 中已有的 `prepare_keylo_console_business_fixture` 合成账户准备入口创建平台账号、
普通成员和启用 TOTP 的审批人。管理员、普通成员和审批人必须属于本次隔离测试。
不要连接生产或复用正在使用的数据库。

以下测试不需要额外的字典或审计记录种子；测试通过真实角色创建和成员授权产生必要记录。
临时角色绑定在每个测试结束时恢复，归档审批流程在测试结束时停用。
测试核对字典目录的实际能力与保留规则、按动作及结果查询审计、公告直接归档拒绝、
具名审批人的 TOTP、执行前撤权、恢复后的执行、操作回执和审计。
只含审计读取权限的成员不得读取角色创建记录。
使用无头 Chromium，在隔离服务完成首次安装及合成账号准备后运行：

```bash
KEYLO_E2E_REAL=1 pnpm --filter @likanug-console/admin exec playwright \
  test -c playwright.keylo.config.ts --project=real --grep 'real P0'
```

复用 `KEYLO_E2E_BASE_URL`、`KEYLO_E2E_ORGANIZATION`、`KEYLO_E2E_USERNAME`、
`KEYLO_E2E_PASSWORD`、`KEYLO_E2E_MEMBER_*`、`KEYLO_E2E_MFA_*` 和 `KEYLO_E2E_TOTP_SEED`
合成环境变量。测试结束后清理本轮独立数据库及服务，不将其作为生产验收。

### 站内收件统计真实验收

用同源代理连接静态构建和隔离的 Keylo 实例。使用已有真实业务测试的合成账户变量
`KEYLO_E2E_USERNAME` 和 `KEYLO_E2E_PASSWORD`，以及 `KEYLO_E2E_PLATFORM_*` 和 `KEYLO_E2E_MEMBER_*` 对应的用户名和密码。
平台账户能读取平台和主组织的健康诊断与公告；管理员能读取主组织和第二组织的健康诊断与公告，并能管理主组织成员角色。

- `KEYLO_E2E_ORGANIZATION` 与 `KEYLO_E2E_INBOX_HEALTH_OTHER_ORGANIZATION` 指定两个组织名称。
- `KEYLO_E2E_INBOX_HEALTH_COUNTS` 是包含 `platform`、`organization` 和 `otherOrganization` 的 JSON 对象。每项按顺序填写观测时间窗内的发布次数和实际写入的收件记录数。三个数组必须不同，主组织收件数须大于零。
- `KEYLO_E2E_INBOX_HEALTH_ANNOUNCEMENT_ROLE` 指定普通成员在主组织内可撤销的公告读取角色 ID。成员须通过另一个角色保留健康诊断访问权限。测试结束后恢复原角色。

在仓库根目录运行以下命令。`KEYLO_E2E_BASE_URL` 指向本机 Console 代理地址。

```bash
KEYLO_E2E_REAL=1 KEYLO_E2E_INBOX_HEALTH=1 pnpm --filter @likanug-console/admin exec playwright \
  test -c playwright.keylo.config.ts --project=real --grep 'real inbox health metrics obey scope and permission changes'
```

### 平台身份源目录真实验收

使用隔离 Keylo 和 Console 的本机同源代理。为 `KEYLO_E2E_PLATFORM_USERNAME` 和
`KEYLO_E2E_PLATFORM_PASSWORD` 配置拥有 `platform.identity_sources.read` 的合成平台账号，
为 `KEYLO_E2E_USERNAME` 和 `KEYLO_E2E_PASSWORD` 配置仅有组织权限的合成管理员。

- `KEYLO_E2E_IDENTITY_SOURCE_QUERY` 指定测试搜索词。准备一个启用的 OAuth 2.0 平台源、一个停用的上游 OIDC 平台源，以及一个绑定组织的测试身份源。三者的名称或显示名称均应匹配该搜索词。
- `KEYLO_E2E_IDENTITY_SOURCE_ACTIVE` 和 `KEYLO_E2E_IDENTITY_SOURCE_DISABLED` 分别填写两个平台源的准确名称。

将 `KEYLO_E2E_BASE_URL` 设为本机 Console 代理地址，在仓库根目录执行以下命令。用例核对搜索只显示两个平台源，组合筛选分别返回对应行，组织管理员直接读取时收到 403。

```bash
KEYLO_E2E_REAL=1 pnpm --filter @likanug-console/admin exec playwright \
  test -c playwright.keylo.config.ts --project=real --grep 'real platform identity sources list and filter'
```

### 平台身份源启停真实验收

在隔离空库安装 Keylo 和 Console。合成平台账号须持有身份源读写和平台审计权限，
并完成本人 TOTP 注册。`KEYLO_E2E_TOTP_SEED` 仅在测试进程内提供。测试先登录，再使用新的
验证码窗口确认每次变更。`KEYLO_E2E_IDENTITY_SOURCE_TARGET` 指定已启用的合成上游 OIDC 身份源名称。
测试停用后重新启用该源，核对强 ETag、操作 ID、审计和回执。已撤销的会话和授权不会恢复。
切勿对生产身份源运行此测试。

```bash
KEYLO_E2E_REAL=1 KEYLO_E2E_PLATFORM_IDENTITY_SOURCE_STATUS=1 pnpm --filter @likanug-console/admin exec playwright \
  test -c playwright.keylo.config.ts --project=real --grep 'real platform identity source status requires TOTP and records audit'
```

### 平台证书撤销真实验收

使用隔离空库和同源 Console。合成平台账号须持有证书读写与平台审计权限，并完成本人 TOTP 注册。
仅在测试进程中提供 `KEYLO_E2E_TOTP_SEED`。`KEYLO_E2E_CERTIFICATE_TARGET` 指定一张已签发的合成平台证书 ID。
测试会永久撤销该证书，核对强 ETag、操作回执和审计。每次运行须准备新的合成证书。不要使用生产证书。

```bash
KEYLO_E2E_REAL=1 KEYLO_E2E_PLATFORM_CERTIFICATE_REVOCATION=1 pnpm --filter @likanug-console/admin exec playwright \
  test -c playwright.keylo.config.ts --project=real --grep 'real platform certificate revocation requires TOTP and records audit'
```

### 平台证书目录真实验收

平台证书目录真实专项使用空库安装 Keylo 和 Console，再在隔离库准备合成的签发记录。
平台账号须持有 `platform.private_ca.certificates.read`。`KEYLO_E2E_CERTIFICATE_SERIAL`
指定唯一一条已撤销的平台证书序列号。可以加入组织范围的已撤销记录核对隔离。
使用同源代理和以下真实浏览器用例验证筛选与授权。

```bash
KEYLO_E2E_REAL=1 pnpm --filter @likanug-console/admin exec playwright \
  test -c playwright.keylo.config.ts --project=real --grep 'real platform certificate metadata and permissions'
```

### 平台证书续期告警真实验收

使用独立的 PostgreSQL 测试库、Keylo 和本机 Console 同源代理。库名须匹配
`^keylo_console_renewal_alerts_browser_[a-z0-9_]+$`。先用 `renewal-alert-admin-...` 合成账号
完成 SaaS 安装。用户名须匹配 `renewal-alert-admin-[a-z0-9_-]+`。平台账号须持有
`platform.private_ca.certificates.read`。在 Keylo 仓库运行以下命令。`TEST_DATABASE` 是隔离库名，
`KEYLO_E2E_PLATFORM_USERNAME` 是本次安装的合成平台用户名。使用已配置的本机 PostgreSQL 连接。

```bash
psql -v ON_ERROR_STOP=1 -v source_admin="$KEYLO_E2E_PLATFORM_USERNAME" \
  --dbname "$TEST_DATABASE" -f tests/fixtures/keylo-console-renewal-alerts/seed.sql
```

`source_admin` 选项须放在 `-f` 之前。脚本创建仅有组织角色的 `renewal-alerts-org-admin`，
该账号复用本次隔离安装的合成密码。脚本失败时先检查库名和合成管理员记录，再重试。

设置 `KEYLO_E2E_BASE_URL` 为本机代理地址。仅在测试进程中安全提供
`KEYLO_E2E_PLATFORM_USERNAME`、`KEYLO_E2E_PLATFORM_PASSWORD`、`KEYLO_E2E_USERNAME` 和
`KEYLO_E2E_PASSWORD`。后两个变量使用种子创建的组织管理员账号。用例核对 25 条告警、任务状态、
第二页、7 天窗口、已过期筛选和 320px 布局，并检查组织管理员收到 403。测试只读取告警。

```bash
KEYLO_E2E_REAL=1 KEYLO_E2E_RENEWAL_ALERTS=1 pnpm --filter @likanug-console/admin exec playwright \
  test -c playwright.keylo.config.ts --project=real --grep 'real platform certificate renewal alerts'
```

### 平台证书续期恢复真实验收

使用隔离 PostgreSQL 测试库、Keylo 和本机 Console 同源代理。先完成 SaaS 安装，并为合成平台账号
显式授予 `platform.private_ca.certificates.read`、`platform.private_ca.certificates.write`
和 `platform.audit.read`，完成本人 TOTP 注册。默认平台管理员不一定持有证书写权限。按 Keylo 仓库的
`tests/fixtures/keylo-console-renewal-recovery/seed.sql` 准备合成证书和任务。
测试使用 `renewal-recovery-ready`，会提交一次恢复任务。每次运行须重新准备隔离数据。
测试同时检查已有恢复任务、缺少原签发记录和组织证书的访问边界。禁止使用生产数据。

仅在测试进程中安全提供 `KEYLO_E2E_PLATFORM_USERNAME`、`KEYLO_E2E_PLATFORM_PASSWORD` 和
`KEYLO_E2E_TOTP_SEED`。设置 `KEYLO_E2E_BASE_URL` 为本机代理地址。用例核对复验请求、
强 ETag、操作回执和平台审计。

```bash
KEYLO_E2E_REAL=1 KEYLO_E2E_PLATFORM_CERTIFICATE_RENEWAL_RECOVERY=1 pnpm --filter @likanug-console/admin exec playwright \
  test -c playwright.keylo.config.ts --project=real --grep 'real platform certificate renewal recovery'
```

### 平台信任域停用真实验收

使用隔离空库和同源 Console。合成平台账号须持有信任域读写和平台审计权限，并完成本人 TOTP 注册。
`KEYLO_E2E_TOTP_SEED` 只在测试进程中提供。`KEYLO_E2E_TRUST_DOMAIN_TARGET` 指定已启用的合成平台信任域 ID。
测试会永久停用该域，核对强 ETag、操作回执和审计。每次运行准备新的合成域，禁止使用生产信任域。

```bash
KEYLO_E2E_REAL=1 KEYLO_E2E_PLATFORM_TRUST_DOMAIN_DISABLE=1 pnpm --filter @likanug-console/admin exec playwright \
  test -c playwright.keylo.config.ts --project=real --grep 'real platform trust domain disable requires TOTP and records audit'
```

### 平台信任域目录真实验收

使用隔离 Keylo 和本机 Console 同源代理。平台账号须持有 `platform.private_ca.trust_domains.read`，
另准备仅有组织权限的合成管理员。`KEYLO_E2E_TRUST_DOMAIN_NAME` 指定唯一一条已停用的平台
信任域名称。隔离库另准备同为停用状态的组织信任域，核对它不会计入平台列表。

```bash
KEYLO_E2E_REAL=1 pnpm --filter @likanug-console/admin exec playwright \
  test -c playwright.keylo.config.ts --project=real --grep 'real platform trust domain status and permissions'
```

### 平台证书签发策略目录

真实浏览器测试应使用隔离 Keylo 3.0 空库安装和同源代理。平台账号持有
`platform.private_ca.profiles.read`，另准备只有组织权限的合成管理员。
`KEYLO_E2E_CERTIFICATE_PROFILE_NAME` 指定隔离环境唯一一条已撤销平台证书配置，其版本为
`9007199254740993`；应包含其他状态及组织范围配置作为对照。仅以目录读取验收，不执行签发。

```sh
KEYLO_E2E_REAL=1 pnpm --filter @likanug-console/admin exec playwright test -c playwright.keylo.config.ts --project=real --grep 'real platform certificate profile status and permissions'
```

### 平台证书签发策略激活真实验收

使用隔离空库和同源 Console。合成平台账号须持有策略读写和平台审计权限，并完成本人 TOTP 注册。
`KEYLO_E2E_TOTP_SEED` 仅在测试进程内提供。`KEYLO_E2E_CERTIFICATE_PROFILE_TARGET` 指定父信任域已启用的合成草稿 ID。
测试会激活草稿并核对强 ETag、操作回执和审计。激活无法恢复为草稿，每次运行须准备新的合成策略。

```sh
KEYLO_E2E_REAL=1 KEYLO_E2E_PLATFORM_CERTIFICATE_PROFILE_ACTIVATION=1 pnpm --filter @likanug-console/admin exec playwright \
  test -c playwright.keylo.config.ts --project=real --grep 'real platform certificate profile activation requires TOTP and records audit'
```

### 平台工作负载身份目录

真实浏览器测试使用隔离 Keylo 空库安装和本机 Console 同源代理。平台账号须持有
`platform.workload_identities.read`，另准备仅有组织权限的合成管理员。
准备 22 条平台绑定，包含设备和服务主体、启用和停用状态，以及唯一一条已撤销绑定。
`KEYLO_E2E_WORKLOAD_IDENTITY_PRINCIPAL_ID` 指定该已撤销绑定的主体 ID。
另准备一条组织范围的已撤销绑定，用于核对平台目录的范围隔离。
用例检查分页、筛选、返回字段和组织管理员访问拒绝。绑定状态来自保存的记录，认证结果取决于实际请求的验证。

```sh
KEYLO_E2E_REAL=1 pnpm --filter @likanug-console/admin exec playwright test -c playwright.keylo.config.ts --project=real --grep 'real platform workload identity bindings and permissions'
```

### 平台工作负载绑定停用与撤销真实验收

在隔离空库和同源 Console 中准备两条不同的合成启用绑定。平台账号须持有工作负载身份读写和平台审计权限，并完成本人 TOTP 注册。
`KEYLO_E2E_WORKLOAD_IDENTITY_DISABLE_TARGET` 和 `KEYLO_E2E_WORKLOAD_IDENTITY_REVOKE_TARGET` 分别指定绑定 ID。
`KEYLO_E2E_TOTP_SEED` 仅在测试进程内提供。测试核对两次变更的版本、操作回执和审计，原因只保存在绑定记录中。
停用和撤销均无法恢复。每次运行须准备新的合成绑定。

```sh
KEYLO_E2E_REAL=1 KEYLO_E2E_PLATFORM_WORKLOAD_IDENTITY_STATUS=1 pnpm --filter @likanug-console/admin exec playwright \
  test -c playwright.keylo.config.ts --project=real --grep 'real platform workload identity status requires TOTP and records audit'
```

### 组织应用目录真实验收

使用独立的本机 Keylo、Console 同源代理和全新 PostgreSQL 测试库。库名必须匹配
`keylo_console_applications_browser_[a-z0-9_]+`。启用组织管理和资源模块。首次安装时使用
组织名 `Browser applications primary` 和管理员用户名
`browser-applications-admin-acceptance-keylo-01`。仅在测试进程中安全提供账号密码。

在 Keylo 仓库使用 `tests/fixtures/keylo-console-applications/seed.sql`，通过 psql 传入
`organization_id`，为该组织创建 24 条 `Browser application 01` 至 `24`。标识为
`browser-app-01` 至 `browser-app-24`，类型和状态按顺序循环。脚本还创建
`Browser applications secondary` 组织及两条 `Browser secondary 01` 至 `02`。脚本只接受
符合前缀的空测试库。记录首组织 ID，供权限脚本使用。

设置 `KEYLO_E2E_BASE_URL` 为本机 Console 代理地址，`KEYLO_E2E_ORGANIZATION` 为首组织名称，
并安全提供 `KEYLO_E2E_USERNAME`、`KEYLO_E2E_PASSWORD`。将
`KEYLO_E2E_APPLICATIONS_SIGNAL_DIR` 指向本次测试专用的空目录。使用 Keylo 提供的本机监测脚本。
在 Keylo 仓库运行以下命令。变量分别指定首组织 ID、隔离库名、信号目录和本次 Compose 项目名。

```bash
bash tests/fixtures/keylo-console-applications/watch-permission.sh \
  "$ORGANIZATION_ID" "$TEST_DATABASE" "$KEYLO_E2E_APPLICATIONS_SIGNAL_DIR" "$COMPOSE_PROJECT_NAME"
```

监测脚本仅连接本机 Docker，完成一次撤权和恢复后退出。超时或提前退出时，脚本尝试恢复权限。
启动监测后，在另一个终端运行以下命令。

```bash
KEYLO_E2E_REAL=1 corepack pnpm --filter @likanug-console/admin test:e2e:keylo \
  --grep 'real organization applications'
```

浏览器在该目录写入 `revoke.request` 或 `restore.request` 后，监测进程使用同一隔离测试库运行
Keylo 的 `permission.sql`。通过 psql 传入 `organization_id` 和对应的 `action=revoke` 或
`action=restore`。SQL 成功提交后创建对应的 `.done` 文件，浏览器最多等待 30 秒。测试结束时确认
权限已恢复。SQL 失败时不得创建 `.done` 文件，应检查隔离库并执行恢复。每次运行使用新的信号目录。

用例核对分页、名称或标识搜索、状态筛选、空态、窄屏、组织切换和撤权后的数据清除。

### 角色权限变更审计真实验收

在独立测试库中准备具有角色创建、编辑和审计读取权限的合成管理员，并配置
`KEYLO_E2E_BASE_URL`、`KEYLO_E2E_ORGANIZATION`、`KEYLO_E2E_USERNAME` 和
`KEYLO_E2E_PASSWORD`。如服务要求验证码复验，还需在测试进程中提供
`KEYLO_E2E_TOTP_SEED`。测试通过页面创建角色、修改权限、查询审计并核对详情，结束时停用测试角色。
测试在 1647px 和 320px 视口核对对话框完整显示、页面无横向溢出，并检查四组权限标题可滚动到达。
测试不保存登录凭据或验证码。使用本机同源代理和无头 Chromium 执行。

```bash
KEYLO_E2E_REAL=1 KEYLO_E2E_ROLE_PERMISSION_AUDIT=1 pnpm --filter @likanug-console/admin exec playwright \
  test -c playwright.keylo.config.ts --project=real --grep 'real organization role permission audit'
```

### 首次安装与验证器登录

准备独立的空 PostgreSQL 数据库和 Keylo、Console 同源代理。普通安装用例使用
`saas-platform`，并提供 `KEYLO_E2E_ORGANIZATION`。单独的验证器用例使用另一个空库，
启用 `MFA_REQUIRE_FOR_ADMINS` 并配置 `MFA_SECRET_KEY`。只在测试进程中安全提供
`KEYLO_E2E_INSTALLATION_CREDENTIAL`、`KEYLO_E2E_USERNAME` 和 `KEYLO_E2E_PASSWORD`。
`KEYLO_E2E_BASE_URL` 指向本次本机代理。两个用例各执行一次，重复运行前使用新的空库。

```bash
KEYLO_E2E_REAL=1 corepack pnpm --filter @likanug-console/admin exec playwright \
  test -c playwright.keylo.config.ts --project=real --grep 'real installation and session'
KEYLO_E2E_REAL=1 KEYLO_E2E_MFA_INSTALLATION=1 corepack pnpm --filter @likanug-console/admin exec playwright \
  test -c playwright.keylo.config.ts --project=real --grep 'real installation and MFA login'
```

验证器用例从页面读取本次生成的密钥，在内存中计算验证码。安装后等待下一个验证码周期，再验证登录。测试不保存密钥和验证码。

### 全新安装后的管理员 OIDC 双因素验收

准备独立空库，使用 `saas-platform`，启用管理员双因素认证并配置 `MFA_SECRET_KEY`。启动本机
Keylo、Console 同源代理和配对的 Spring 测试客户端构建产物。仅向测试进程安全提供
`KEYLO_E2E_INSTALLATION_CREDENTIAL`、合成的 `KEYLO_E2E_USERNAME`、随机的
`KEYLO_E2E_PASSWORD`、`KEYLO_E2E_ORGANIZATION` 和 `KEYLO_E2E_SPRING_JAR`。
`KEYLO_E2E_BASE_URL` 必须指向本机代理。每次执行使用新的空库。测试在界面绑定验证器，
在内存中使用密钥并等待新的验证码周期，随后验证拒绝和允许授权的完整流程。

```bash
KEYLO_E2E_REAL=1 KEYLO_E2E_OIDC_FRESH_INSTALL=1 pnpm --filter @likanug-console/admin exec playwright \
  test -c playwright.keylo.config.ts --project=real --grep 'real administrator OIDC requires MFA before consent'
```

已有安装仍可使用 `KEYLO_E2E_OIDC_MFA=1`，并在测试进程中提供对应的
`KEYLO_E2E_TOTP_SEED`。两种模式均不保存认证信息。

### 全新安装后的平台信任域和签发策略创建

使用独立空库和本机 `saas-platform` 实例。启用管理员双因素认证并配置
`MFA_SECRET_KEY`。启动 Keylo 和 Console 同源代理，将 `KEYLO_E2E_BASE_URL` 指向本机代理。
仅向测试进程安全提供 `KEYLO_E2E_INSTALLATION_CREDENTIAL`。测试生成合成管理员、随机密码和
组织名称，并在内存中使用验证器密钥。每次执行使用新的空库。

测试通过界面创建信任域，查询并查看详情，再选择活跃域创建签发策略草稿并激活。每次写入均检查
428 验证请求、相同幂等键和正文的重试，以及成功状态。测试随后停用信任域，检查页面状态、
操作回执和平台审计详情。停用不可恢复，仅在本次隔离测试库运行。

```bash
KEYLO_E2E_REAL=1 KEYLO_E2E_PLATFORM_CREATION=1 pnpm --filter @likanug-console/admin exec playwright \
  test -c playwright.keylo.config.ts --project=real --grep 'real platform trust domain and certificate profile creation'
```

### 全新安装后的平台工作负载创建和维护

准备独立空 PostgreSQL 测试库和本机 `saas-platform` 实例。启用管理员双因素认证并配置
`MFA_SECRET_KEY`。启动本机 Keylo 和 Console 同源代理，将 `KEYLO_E2E_BASE_URL` 指向该代理。
仅向测试进程安全提供 `KEYLO_E2E_INSTALLATION_CREDENTIAL`。每次运行使用新的空库。
本用例需要本机 OpenSSL 3。可通过 `KEYLO_E2E_OPENSSL3` 指定其可执行文件路径。

测试安装首位管理员并完成验证器登录，通过页面创建信任域。测试使用 OpenSSL 3 生成合成的
SPIFFE 公开叶证书，私钥直接写入 `/dev/null`。证书只在测试进程内使用。测试通过内存文件
导入证书并新建设备主体，再通过搜索选择该主体创建第二个绑定。测试查询绑定、查看详情，
分别停用和撤销两个绑定。每次写入检查 428 验证请求、相同操作 ID 和正文的 TOTP 重试、
成功响应、目标及审计回执。停用和撤销不可恢复，只能在本次隔离库执行。

```bash
KEYLO_E2E_REAL=1 KEYLO_E2E_WORKLOAD_CREATION=1 pnpm --filter @likanug-console/admin exec playwright \
  test -c playwright.keylo.config.ts --project=real --grep 'real platform workload creation and management'
```

### 全新安装后的平台身份源创建和维护

使用独立空 PostgreSQL 测试库和本机 `saas-platform` 实例。启用管理员双因素认证，配置
`MFA_SECRET_KEY` 和指向受保护密钥环文件的 `PROVIDER_CREDENTIAL_KEYRING_FILE`。
启动 Keylo 和 Console 同源代理，将 `KEYLO_E2E_BASE_URL` 指向该本机代理。仅向测试进程
安全提供 `KEYLO_E2E_INSTALLATION_CREDENTIAL`。每次运行使用新的空库。

测试安装首位管理员并完成验证器登录，使用进程内生成的合成凭据和 HTTPS
`example.test` 发行者创建 OIDC 身份源。测试检查默认停用、查询、详情、修改显示名称、
轮换密钥、启用和停用。每次写入检查 428 验证请求、相同操作 ID 和正文的 TOTP 重试、
成功响应、操作回执和审计。测试检查响应和界面不显示客户端密钥。浏览器仅允许本机同源请求，
不访问发行者，不保存截图、录像或跟踪。测试不得用于生产环境。

```bash
KEYLO_E2E_REAL=1 KEYLO_E2E_IDENTITY_MANAGEMENT=1 pnpm --filter @likanug-console/admin exec playwright \
  test -c playwright.keylo.config.ts --project=real --grep 'real platform identity source creation and management'
```

### 全新安装后的组织角色权限编辑

准备独立空 PostgreSQL 测试库和本机 `saas-platform` 实例。启用管理员双因素认证并配置
`MFA_SECRET_KEY`。启动 Keylo 和 Console 同源代理，将 `KEYLO_E2E_BASE_URL` 指向该本机代理。
仅向测试进程安全提供 `KEYLO_E2E_INSTALLATION_CREDENTIAL`。每次运行使用新的空库。

测试通过安装向导创建合成管理员和组织，绑定验证器并登录。测试从组织角色页面创建角色，
刷新列表后从该行点击“编辑权限”，移除“查看参数”并增加“查看字典”。两次写入均核对 428
验证请求、相同操作 ID 和正文的 TOTP 重试、成功响应、操作回执和审计。测试再次刷新，核对
角色详情和编辑表单中的权限。浏览器仅允许本机同源请求，不保存验证码、密钥或跟踪。

```bash
KEYLO_E2E_REAL=1 KEYLO_E2E_INSTALLATION_ROLE_PERMISSIONS=1 pnpm --filter @likanug-console/admin exec playwright \
  test -c playwright.keylo.config.ts --project=real --grep 'real installed administrator creates and edits organization role permissions'
```
