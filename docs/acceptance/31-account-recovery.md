# 账号恢复开发与验收

## 正式版目标与本机配对结果

Keylo Console 1.1.0 配对 Keylo 3.1.0。开发顺序见[双仓主计划第 10 节](https://github.com/bruceblink/Keylo/blob/main/docs/plans/01-keylo-development-plan.md#10-keylo-v31-后续计划)。
当前 rc.1 仅覆盖 K31-01 和 K31-02。接下来依次验证管理员隔离、接管与组织授权、限时支持和跨仓发布条件。
前端只展示后端返回的可用操作，不以界面隐藏代替服务端授权。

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

| 测试标题                                                                          | 额外开关和输入                                                       |
| --------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `real account recovery installation rebind and replacement codes`                 | `KEYLO_E2E_ACCOUNT_RECOVERY=1`，安装凭据、用户名、密码及所需组织名称 |
| `real administrator OIDC requires MFA before consent`                             | `KEYLO_E2E_OIDC_FRESH_INSTALL=1`，同上，并准备 OIDC 回调测试服务     |
| `real personal authenticator self-service`                                        | `KEYLO_E2E_ACCOUNT_TOTP=1`，独立普通账号的用户名和密码               |
| `real email binding and password reset preserve authenticator and recovery codes` | `KEYLO_E2E_ACCOUNT_EMAIL=1`，安装输入及本机 Mailpit 地址             |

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
