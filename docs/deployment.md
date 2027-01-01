# Keylo Console 同源部署

## 版本配对与发布顺序

已发布的 Console v1.0.3 配对 Keylo v3.0.4。Keylo 标签与提交已固定，发行资产以对应 Release 和镜像元数据为准。当前 Console 1.1.0-rc.1 与 Keylo 3.1 属于候选版本，须按精确提交与规格摘要配对。候选尚未创建标签或 Release。

候选静态构建须将 `VITE_KEYLO_CONSOLE_PREVIEW_SOURCE_SHA` 设为可访问的完整 Console 提交 SHA。
页面的源码和许可链接会指向该提交。构建镜像时记录同一提交和候选版本，并核对镜像摘要。
现有正式版标签发布流程只接受 `vX.Y.Z`，候选部署须使用已验证的镜像摘要。

| Console | Keylo  | 核查结论                                                                                                                                                |
| ------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| v1.0.2  | v3.0.3 | 已发布的原配对。                                                                                                                                        |
| v1.0.2  | v3.0.4 | 原有会话字段和接口可按现有客户端解析。旧 Console 不发送活动续期请求，也不显示时限提醒和本人验证器管理。服务端空闲期限仍会生效，不作为完整功能配对部署。 |
| v1.0.3  | v3.0.3 | 原有登录和业务接口保留兼容路径。旧后端没有会话活动、会话策略和本人验证器接口，相应功能不可用。                                                          |
| v1.0.3  | v3.0.4 | 已发布的原配对。核对双方标签、提交和摘要。                                                                                                              |

以上跨版本结论来自接口和客户端源码核对。实际运行范围以对应组合的验收记录为准。升级前备份数据库、密钥和配置，并核对 Keylo 的迁移及恢复说明。

部署前核对 Keylo `v3.0.4` 的发行资产、标签提交及 OpenAPI 文件摘要。Console v1.0.3 的配对清单中 `source_ref` 和 `release` 均为 `v3.0.4`。从对应 Release 获取镜像及校验清单，并核对 `image-metadata.json` 中的 Keylo 配对信息。开发配对按[版本基线](versions.md)核对固定提交。

## 下载与校验

从 Keylo 2.x 等旧版本进入 3.0 须使用独立空库及新部署配置完成首次安装。
禁止复用旧系列数据库或数据卷作为新安装数据。旧版本备份用于独立恢复原版本。
已安装 Keylo 3.0.2 时，按 [Keylo 部署手册](https://github.com/bruceblink/Keylo/blob/main/docs/operations/DEPLOYMENT.md)迁移原数据库，保留管理员、TOTP 和密钥。先备份并验证恢复能力，关闭管理员引导，执行迁移后确认安装状态为 `ready`，再用原管理员和新 TOTP 登录。迁移失败时保留原库和迁移账本，修复后重试。回退前核对旧程序与数据库的兼容性。
版本是否已发布以及离线文件是否可用，以实际 GitHub Release 为准。

已发布的 Console [v1.0.3](https://github.com/bruceblink/Keylo-console/releases/tag/v1.0.3) 配对 [Keylo v3.0.4](https://github.com/bruceblink/Keylo/releases/tag/v3.0.4)。部署时从对应 GitHub Release 下载镜像和校验清单。镜像支持 linux/amd64 和 linux/arm64。历史版本及当前开发配对见[版本基线](versions.md)。

以下示例使用 `v1.0.3` 和对应镜像标签 `1.0.3`。先核对 Release 和镜像元数据中的配对提交。
以下命令只用于已发布版本。使用开发构建时，核对版本基线中的 Keylo 提交与 Console 配对信息。

```bash
set -euo pipefail
version=v1.0.3
mkdir "keylo-console-$version"
gh release download "$version" --repo bruceblink/Keylo-console \
  --pattern "keylo-console-${version#v}-linux-*.docker.tar.gz" \
  --pattern image-metadata.json \
  --pattern SHA256SUMS --dir "keylo-console-$version"
cd "keylo-console-$version"
shasum -a 256 -c SHA256SUMS
arch=$(docker version --format '{{.Server.Arch}}')
case "$arch" in amd64|arm64) ;; *) echo '不支持的 Docker 架构' >&2; exit 1 ;; esac
if docker image inspect "ghcr.io/bruceblink/keylo-console:${version#v}" >/dev/null 2>&1; then
  echo '本地已有同名标签。请先核对并保留现有镜像，再导入。' >&2
  exit 1
fi
docker load -i "keylo-console-${version#v}-linux-${arch}.docker.tar.gz"
```

Linux 也可用 `sha256sum -c SHA256SUMS`。校验失败时停止部署，重新从指定版本下载并核对。核对发布仓库、版本和 `image-metadata.json` 中的架构、源码提交及 Keylo 配对信息。

新构建的元数据使用 `schema_version=2`。开发配对的 `keylo.source_ref` 为 `main`，`keylo.release` 为 `null`。发布标签配对时，`source_ref` 与 `release` 必须是同一个具体 Keylo 标签。按 `keylo.openapi_source_commit` 核对固定提交，并校验 `keylo.openapi_sha256`、`keylo.openapi_version` 和 `keylo.operation_count`。历史镜像保留原元数据格式。

GHCR 访问受限时仍可使用 Release 离线镜像。有 GHCR 访问权限时也可拉取镜像。生产环境使用元数据中的索引摘要固定版本。以下命令需要 `jq`。

```bash
set -euo pipefail
image=$(jq -er '.image' image-metadata.json)
digest=$(jq -er '.digest' image-metadata.json)
docker pull "$image@$digest"
```

离线导入后，Docker 为镜像保留版本标签。可用 `docker image inspect` 取得本地镜像 ID，并按该内容摘要运行。镜像内 `/usr/share/doc/keylo-console/` 保存许可和第三方声明。源码及许可入口指向对应版本标签。许可要求见[开源许可与分发要求](licensing.md)。

## 安装与回退

以下示例使用已导入的单架构镜像启动 Console。外层 HTTPS 代理访问主机的 `127.0.0.1:8080`，并直接将 API 转发至 Keylo。

```bash
set -euo pipefail
reference=$(docker image inspect ghcr.io/bruceblink/keylo-console:1.0.1 --format '{{.Id}}')
docker run -d --name keylo-console --restart unless-stopped \
  -p 127.0.0.1:8080:8080 "$reference"
status=starting
for attempt in {1..30}; do
  status=$(docker inspect --format '{{.State.Health.Status}}' keylo-console)
  case "$status" in healthy) break ;; unhealthy) echo '镜像健康检查失败' >&2; exit 1 ;; esac
  sleep 2
done
if [ "$status" != healthy ]; then echo '等待健康检查超时' >&2; exit 1; fi
```

使用 GHCR 摘要拉取时，将 `reference` 设为上节的 `"$image@$digest"`。如需由 Console 镜像转发 API，可在启动命令中加入 `--network keylo -e KEYLO_API_ORIGIN=http://keylo:2345`。此示例要求已有 `keylo` 网络，且 Keylo 容器可通过 `keylo:2345` 访问。
`KEYLO_API_ORIGIN` 仅接受可信内网 HTTP 来源，格式为 `http://主机名[:端口]`，不得包含凭据、路径、查询或片段。外层代理终止 HTTPS，并覆盖客户端传入的转发头。未设置该变量时，镜像中的 API 路径返回 404。此时外层代理须按下表直接将 Keylo 接口转发至后端。
内网连接超时为 5 秒，仅限制建立连接。默认在 Console 启动时解析上游地址。域名解析结果变化后，重启 Console 以重新解析。修改 `KEYLO_API_ORIGIN` 时须用新值重新创建容器。

使用 Docker 自定义网络时，可设置 `KEYLO_DOCKER_DNS=true`。Console 使用 Docker 内嵌 DNS
重新解析上游主机名，缓存有效期为 5 秒。Keylo 容器重建并更换地址后，后续请求会使用新地址。
两个容器须连接到同一 Docker 网络。未使用 Docker 内嵌 DNS 的环境应保持该变量未设置。
该变量只接受 `true` 或 `false`，不接受自定义 DNS 地址。代理保留原始请求路径、查询和转发头。

部署前保留当前镜像摘要及配对信息。核对 Keylo 版本、HTTPS 来源和代理配置后，检查健康状态、登录、组织切换和 API 请求。回退时用先前验证的镜像摘要和配对 Keylo 版本重新启动容器，恢复对应代理配置。后端全新安装和独立恢复须按 [Keylo 部署手册](https://github.com/bruceblink/Keylo/blob/main/docs/operations/DEPLOYMENT.md) 执行。禁止将新后端连接旧库，或让旧后端连接新库。

独立部署 Keylo Rust 服务和 Console 镜像。浏览器通过同一个 HTTPS 来源访问两者。
将 Keylo 的公开 issuer 配置为该来源。镜像中的站点位于 `/usr/share/keylo-console/dist`。
反向代理应保留请求方法、路径、查询、请求体、Cookie、`Accept`、`Set-Cookie` 和 `Location`。

## 路径与代理

| 路径                                                                        | 处理方                   |
| --------------------------------------------------------------------------- | ------------------------ |
| `/api/v1`、`/api/v1/*`                                                      | Keylo 产品 API           |
| `/v1/oidc/authorize`、`/v1/oidc/login`、`/v1/oidc/consent`                  | Keylo OIDC 协议接口      |
| `/.well-known/openid-configuration`、`/.well-known/jwks.json`               | Keylo 发现和公钥接口     |
| `/v1/oidc/token`、`/v1/oidc/userinfo`                                       | Keylo 令牌和用户信息接口 |
| `/v1/upstream/oidc/{source_name}/login`、`/v1/upstream/oidc/callback`       | Keylo 外部身份登录与回调 |
| `/v1/auth/password-reset/request`、`/v1/auth/password-reset/confirm`        | Keylo 密码恢复接口       |
| `/v1/auth/email-verification/confirm`                                       | Keylo 邮箱验证接口       |
| `/oidc/authorize`、`/account/password-reset`、`/account/email-verification` | Console 公共页面         |
| `/setup`、`/sign-in`、管理台页面                                            | Console                  |

OIDC 发现、JWKS、令牌等标准接口也须按实际对外协议配置转发至 Keylo。
产品安装使用 `/api/v1/bootstrap` 和 `/api/v1/installation`。

以下片段用于已配置证书的外层 HTTPS Nginx 服务。将 `keylo:2345` 改为该代理可访问的 Keylo 地址。外部身份登录路径须由外层代理直接转发至 Keylo。镜像内代理未提供这些路径。

```nginx
client_max_body_size 2m;
location ~ ^/(api/v1(?:/.*)?|\.well-known/(?:openid-configuration|jwks\.json)|v1/oidc/(?:authorize|login|consent|token|userinfo)|v1/upstream/oidc/(?:[A-Za-z0-9_.-]+/login|callback)|v1/auth/(?:password-reset/(?:request|confirm)|email-verification/confirm))$ {
    proxy_pass http://keylo:2345;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto https;
    proxy_set_header X-Forwarded-For $remote_addr;
}
location / {
    proxy_pass http://127.0.0.1:8080;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto https;
    proxy_set_header X-Forwarded-For $remote_addr;
}
```

此片段仅转发列出的产品和 OIDC 协议路径。外层代理须覆盖客户端传入的转发头，并限制 Console 内网端口的访问。将 Keylo 公布的 issuer 配置为外部 HTTPS 来源。应用使用该来源执行发现和令牌兑换。
启用外部 OIDC 登录时，在上游身份服务注册独立客户端，将其回调精确设置为 Keylo 公共地址加 `/v1/upstream/oidc/callback`。在 Keylo 平台身份源中填写对应的发行者、客户端 ID 和独立客户端密钥，并配置受保护的 `PROVIDER_CREDENTIAL_KEYRING_FILE`。确认回调可达且与上游注册值一致后，再启用身份源。不要在日志或代码中保存密钥。
公共页面禁止缓存和嵌入。完整 CSP 还需按实际构建限制脚本、样式和连接来源。
原生同意表单由 Keylo 验证请求后重定向至已注册回调。启用 `form-action` 时，应验证浏览器允许这些回调。
代理访问日志不得记录授权查询、凭据、Cookie 或请求体。仅信任受控代理传入的转发头。

OIDC 页面从地址片段读取授权字段后立即清除片段。
Console 登录通过 `/api/v1/bootstrap` 获取防伪令牌，再通过 `/api/v1/session`
提交密码。Keylo 要求第二因素时，Console 通过 `/api/v1/session/verification`
提交验证码。完成登录后，Console 重新读取 OIDC 授权状态。
用户明确选择同意或拒绝后，浏览器向 `/v1/oidc/consent` 提交原生表单及防伪令牌。
如果 Keylo 要求当前会话重新验证，页面先说明操作影响。用户确认后，Console 结束当前
会话并重新获取匿名防伪令牌，再开始登录。
原生 `/v1/oidc/login` 仍供符合密码登录策略的旧客户端使用。需要第二因素的账号须通过
Console 完成登录。
忘记密码链接在独立标签打开 `/account/password-reset`，不携带授权参数。
邮件中的恢复和验证链接使用 `#token=`。Console 清除片段后只在内存中使用该凭据。

## 本机联调

保持已有的 5173 Console 和 2345 Keylo 服务。开发代理原样转发上述 API，
页面路径由 5173 提供。设置 `KEYLO_API_ORIGIN` 时只填写无路径和凭据的服务来源。
Keylo 的公开 issuer 应指向浏览器访问的来源。通过实际客户端发起 OIDC 授权，
并使用隔离邮件服务检查恢复链接。浏览器测试默认后台无头运行。
