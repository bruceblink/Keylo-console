# 账号恢复开发与验收

## Keylo Console 1.1.0 普通用户与 GitHub 登录增补 K31-F2

2027-01-02，按 [Keylo 普通用户设计](https://github.com/bruceblink/Keylo/blob/main/docs/design/08-keylo-31-personal-identity.md)和双仓主计划 K31-03U 执行。此处仅增加验收要求，未变更实际 OpenAPI 配对。保留 K31-F1 四组验收。

1. U1：账号列表分别展示账号类型、登录方式和成员关系。类型区分普通用户、运营方工作账号、客户托管账号。租户用户按有效成员关系筛选。个人账号加入两个租户仍只占一个账号，零成员显示「尚未加入租户」，不显示系统默认组织。租户管理员只能看到本租户内的资料。
2. U2：用户注册与 GitHub 登录由 Keylo 托管授权页提供，管理台登录页不开放管理员注册。管理台仅由有权运营人员按产品配置开放、邀请和关闭状态，显示实际生效策略。接口不可用时不展示可执行入口，不回退到旧注册接口。
3. U3：个人账号安全页由 Keylo 提供，列出原生登录及 GitHub 绑定状态、最近变更和可用恢复路径。绑定前明确当前账号、目标 GitHub 账号和授权范围。解绑最后一种方式时先引导设置备用凭据。运营人员不能代替用户证明 GitHub 所有权。拒绝、冲突、服务中断和验证过期分别提供安全重试入口。
4. U4：邀请页展示当前身份和目标客户、组织、产品及角色；身份不符可切换，打开链接不自动入租。切换上下文清空旧列表、选中项及缓存；退出租户不删除个人账号。普通用户不得因登录成功就进入管理工作台，按原授权请求返回业务应用。
   - 邮箱专项：分别标明「当前账号」「邀请收件地址」。主体、主邮箱版本和邀请均有效时才提供确认；仅普通成员邀请允许个人账号按租户策略补验不同地址，此时提示「仅验证本次邀请，不更换登录邮箱」。冲突时只提供切换账号或联系邀请人，不展示其他账号信息。覆盖邀请过期、重发、并发接受、改邮箱后旧邀请失效。加入或退出不要求解除 GitHub 绑定。
   - K31-F2 修订 1：首位管理员、接管和管理授权只接受匹配的已验证主邮箱及近期多因素验证。隐藏补验入口，禁止前端自行升级权限。主邮箱改回原值也要求重发旧邀请。待注册、已注册待接受、已接受、已撤销分别显示；注册完成不自动跳进租户。响应丢失先查原操作，已离职不得重建成员。
   - 注册关闭与禁用 GitHub 分别展示。仅有一种登录方式时不提供直接解绑，引导先建立可用的独立方式。切换账号废弃旧补验。验证两个账号并发补验同一工作地址、产品切换需企业登录、拒绝后不泄露其他主体资料。
5. U5：以配对接口更新统一客户端。分别执行模拟浏览器回归、隔离环境双仓联调、获准的真实 GitHub 验证。覆盖窄屏、键盘、明暗主题、错误重试、跨标签退出、原实验返回和失效首页兜底。记录各自证据，不以模拟成功替代真实授权。

## Keylo Console 1.1.0 联合设计冻结 K31-F1

2027-01-02，依照 [Keylo 3.1 管理员分层设计](https://github.com/bruceblink/Keylo/blob/main/docs/design/07-keylo-31-administrator-boundaries.md)
与[冻结变更 #130](https://github.com/bruceblink/Keylo/pull/130)。本节是界面验收要求，不代表 rc.1 已实现。
不另立开发顺序，不提前修改配对提交和 OpenAPI。改变业务范围须经所有者确认并同步两仓。

- 安装只收集运营方名称和首位平台管理员信息。安装完成进入平台工作台，允许客户数为零；
  空状态提供「开通首个租户」。不将旧版的客户组织名称字段直接改名复用。服务端能力不匹配时明确提示升级。
- 「运营团队」管理内部组织、人员和岗位。分配客户只显示运营责任，不显示进入客户业务的默认入口。
  「客户与租户」区分「新客户开通」「已有租户增购」「旧安装移交」。以客户编号、租户编号和产品编号核对目标，
  不按重名自动选择。新客户填写名称、首位管理员邮箱、产品、套餐、额度。增购不要求重填管理员或新建组织。
- 分别显示开通进度、邀请有效性、邮件投递和各产品的状态。待激活根组织不可进入。
  投递失败可在原申请重试；改邮箱或重发须明确提示旧链接失效。连接中断后查询原操作，不另开租户。
  把「仅撤销邀请」与「取消整次开通」分开，分别说明重邀和额度释放结果。
- 接收页展示客户、根组织、产品及当前账号。打开链接不激活。账号不匹配可切换账号；
  完成当前主邮箱验证、验证器设置及恢复码保存确认后，由本人明确接受。已接受、过期、被替换或撤销显示明确结果，
  不静默发新邀请。首次激活成功后进入租户工作台，不自动代客户开通业务权限。
- 客户管理员明确选择租户与产品。切换时清空旧列表、详情、选择和未提交操作，丢弃旧请求结果。
  分别确认「停用本产品」与「停用整个租户」，列出影响范围；恢复租户不自动恢复单独停用的产品。
  降额超限只限制新增。最后一个产品停用后，租户管理员仍能进入管理页。
- 旧安装显示接管人和确认进度，未完成登录和确认不撤旧权限。支持请求展示申请人、处理人、客户审批人、
  产品、组织、操作、有效期和撤销结果。无法满足人员分离时不可批准。以前端提示配合后端逐次授权。

### 交付前验证

使用甲、乙两个合成客户及 A、B 两个产品。执行 K31-F1 全部四组样例，逐项保存前端状态、
请求标识、后端结果和审计依据。补测双击提交、断线后继续、旧链接、投递重试、并发撤销和迟到响应。
断言停用甲的 A 后甲的 B、乙的 A 保持可用。验证中英文、键盘操作、移动端和明暗主题。
分别记录模拟接口测试和真实 Keylo、隔离 PostgreSQL、测试邮箱、无头浏览器联调。
不得把测试邮箱投递写成真实外部送达。不得用当前账号恢复结果替代以上验收。

## 正式版目标与本机配对结果

Keylo Console 1.1.0 配对 Keylo 3.1.0。开发顺序见[双仓主计划第 10 节](https://github.com/bruceblink/Keylo/blob/main/docs/plans/01-keylo-development-plan.md#10-keylo-v31-后续计划)。
当前 rc.1 仅覆盖 K31-01 和 K31-02。接下来依次验证管理员隔离、接管与组织授权、限时支持和跨仓发布条件。
前端只展示后端返回的可用操作，不以界面隐藏代替服务端授权。

当前安装向导配对 Keylo OpenAPI 1.26.0。SaaS 使用站点名称初始化运营方，不发送 `organization_name`。
零客户安装后的真实平台会话、权限和首次开通仍待联调。以下 1.25.0 的验收记录只适用于当时的配对版本。

2027-01-02（北京时间）在 Console `b2eb48efe1024b4c38e9fb9a1bebfd44e43b847b` 的基础上更新
[配对清单](../../.github/keylo-openapi-pair.json)至 Keylo `fbacb90b67ae8c4d830af670a6ed29ae9b181f47`。
规格为 OpenAPI 1.25.0，119 条路径、158 个唯一操作，文件摘要不变。

使用 Node.js 24.22.2、pnpm 12.30.1 和正式构建产物。静态检查、构建、713 项单元测试和
325 项浏览器组件测试通过。Playwright 契约测试 333 项通过，另 1 项真实 OIDC 场景跳过，未计入本次通过数。
按下文邮箱用例，用本机回环 HTTP 同源代理、独立 PostgreSQL 17.12、
真实 Keylo 和 Mailpit v1.21.8 运行无头 Chromium，1 项通过。旧密码和旧会话失效，
原验证器登录与离线恢复码换绑成功。本轮未验证外部邮件投递、生产环境和正式发布。

## K31-01 历史验收

K31-01 的安装、本人验证器管理和登录前换绑已接入候选界面。Console 配对已合并至 Keylo
`main` 的提交 [`0fd519539e0912318ad5923c2d8fe11a63e97923`](https://github.com/bruceblink/Keylo/commit/0fd519539e0912318ad5923c2d8fe11a63e97923)。
OpenAPI 为 `1.24.0`、154 个操作，SHA-256 为
`61d30c48cace6de2a14841c3bb5641be06f76d0be78f8425e80562c3def12a51`。
后端全量测试 1295 项通过。默认忽略的 385 项中，相关定向测试按用例去重后 35 项通过。
隔离 PostgreSQL 17.12、nginx 和 Console 正式打包产物上的真实 Chromium 验收中，
账号安装与恢复码换绑、普通用户验证器自助管理、管理员完成 MFA 后进入 OIDC 授权三项均通过。
Console 最终配对候选的 `check:static`、生产构建和规格配对检查通过。708 项单元测试、
325 项 Chromium 组件测试和 331 项 Playwright 契约测试通过。需要真实环境的 1 项 OIDC 场景
已在隔离配对测试中单独通过。上述证据限于本机隔离环境，不包含远端 CI、发布或生产部署验收。
K31-01 已完成上述隔离验收。K31-02 在其基础上增加本人邮箱绑定和密码恢复。
邮箱候选的配对提交及最终验收结果以本次配对清单和交付记录为准。

## 验收范围

- 安装和本人启用须声明 `recovery_codes: true`。成功后显示十枚码，用户确认离线保存后才继续。
- 登录前使用密码和单枚恢复码申请换绑。新验证器通过验证后，旧密钥、旧码和旧会话失效。
- 已登录用户可使用当前密码和未使用验证码换绑或补领。补领会立即替换旧码。
- 页面只在内存中保留密钥与恢复码。取消或过期清除登记信息。结果未知时先检查登录状态，
  不自动重放写请求。恢复码丢失后须本人复验并重新生成。
- 核对旧客户端收到 `client_upgrade_required`、旧服务缺少恢复能力和双语界面。
  原生登录启用 TOTP 后须提交 `totp_code`，恢复码只能用于换绑。

## 真实浏览器验收

使用独立的本机 Keylo PostgreSQL、nginx 同源代理和 Console 正式静态产物。
浏览器使用无头模式，禁止截图、录像和追踪。凭据由测试启动方在内存中提供。
设置 `KEYLO_E2E_REAL=1` 和无凭据的本机 `KEYLO_E2E_BASE_URL`。
每项新安装测试须使用独立的空数据库。

| 测试标题                                                                          | 额外开关和输入                                                   |
| --------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `real account recovery installation rebind and replacement codes`                 | `KEYLO_E2E_ACCOUNT_RECOVERY=1`，安装凭据、用户名和密码           |
| `real administrator OIDC requires MFA before consent`                             | `KEYLO_E2E_OIDC_FRESH_INSTALL=1`，同上，并准备 OIDC 回调测试服务 |
| `real personal authenticator self-service`                                        | `KEYLO_E2E_ACCOUNT_TOTP=1`，独立普通账号的用户名和密码           |
| `real email binding and password reset preserve authenticator and recovery codes` | `KEYLO_E2E_ACCOUNT_EMAIL=1`，安装输入及本机 Mailpit 地址         |

运行时按标题筛选，避免在同一数据库重复安装。

```sh
pnpm --filter @likanug-console/admin exec playwright test -c playwright.keylo.config.ts --project=real --grep 'real account recovery installation rebind and replacement codes'
pnpm --filter @likanug-console/admin exec playwright test -c playwright.keylo.config.ts --project=real --grep 'real administrator OIDC requires MFA before consent'
pnpm --filter @likanug-console/admin exec playwright test -c playwright.keylo.config.ts --project=real --grep 'real personal authenticator self-service'
pnpm --filter @likanug-console/admin exec playwright test -c playwright.keylo.config.ts --project=real --grep 'real email binding'
```

安装输入变量为 `KEYLO_E2E_INSTALLATION_CREDENTIAL`、`KEYLO_E2E_USERNAME`、
`KEYLO_E2E_PASSWORD` 和按需使用的 `KEYLO_E2E_ORGANIZATION`。普通账号使用
`KEYLO_E2E_TOTP_USERNAME` 和 `KEYLO_E2E_TOTP_PASSWORD`。不得把凭据写入命令行或日志。
邮箱测试还需 `KEYLO_E2E_SMTP_API_URL`，指向独立的本机 Mailpit API。自签名测试 HTTPS 可设置
`KEYLO_E2E_TLS_SPKI`，值为测试证书公钥的 Base64 SHA-256 摘要。测试在内存中读取邮件链接，
验证邮箱绑定、密码重置、旧会话和旧密码失效、原验证器登录及离线码换绑。详见[测试指南](../testing.md)。
