# Keylo Console 同源部署

## 下载与校验

Console [v1.0.0](https://github.com/bruceblink/Keylo-console/releases/tag/v1.0.0) 配对 Keylo v3.0.0。下载静态包、对应源码包和校验清单。

```bash
version=v1.0.0
mkdir "keylo-console-$version"
gh release download "$version" --repo bruceblink/Keylo-console \
  --pattern "keylo-console-${version#v}-dist.tar.gz" \
  --pattern "keylo-console-${version#v}-source.tar.gz" \
  --pattern SHA256SUMS --dir "keylo-console-$version"
cd "keylo-console-$version"
sha256sum -c SHA256SUMS
tar -tzf "keylo-console-${version#v}-dist.tar.gz"
```

macOS 可用 `shasum -a 256 -c SHA256SUMS`。校验失败时停止部署，重新从指定版本下载并核对。校验清单用于检查下载内容的一致性。核对发布仓库和版本链接后再使用制品。

静态包的根目录包含 `dist/`、`release.json`、`CHANGELOG.md`、`LICENSE`、`DEPENDENCY-LICENSES.md` 和部署、许可及第三方声明文档。源码包包含 `keylo-console-1.0.0/` 下该版本的仓库源码。部署前核对 `release.json` 中的版本、提交、Keylo 镜像摘要和 OpenAPI 配对信息。保留源码包，并通过可访问的版本下载地址向网络使用者提供对应源码。许可要求见[开源许可与分发要求](licensing.md)。

## 安装与回退

将静态包解压到独立的版本目录。例如，将 `dist/` 解压到 `/srv/keylo-console/releases/1.0.0/`，并将 `current` 指向该版本目录。仅将 `current/dist/` 设为站点根目录。不要公开版本目录、`release.json`、源码归档或许可文件所在的目录。

部署前保留当前版本及其配对信息。核对 Keylo 版本、HTTPS 来源和代理配置后，切换 `current` 并检查登录、组织切换和 API 请求。回退时将 `current` 指回先前验证过的版本，恢复其配对的 Keylo 版本和代理配置。数据库迁移与后端恢复须按 Keylo 的升级和备份说明单独处理，不能仅靠切换静态资源回退数据库。

独立部署 Keylo Rust 服务和 Console 静态资源。浏览器通过同一个 HTTPS 来源访问两者。
将 Keylo 的公开 issuer 配置为该来源。Console 的 `pnpm build` 输出到 `apps/admin/dist`。
反向代理应保留请求方法、路径、查询、请求体、Cookie、`Accept`、`Set-Cookie` 和 `Location`。

## 路径与代理

| 路径                                                                        | 处理方              |
| --------------------------------------------------------------------------- | ------------------- |
| `/api/v1`、`/api/v1/*`                                                      | Keylo 产品 API      |
| `/v1/oidc/authorize`、`/v1/oidc/login`、`/v1/oidc/consent`                  | Keylo OIDC 协议接口 |
| `/v1/auth/password-reset/request`、`/v1/auth/password-reset/confirm`        | Keylo 密码恢复接口  |
| `/v1/auth/email-verification/confirm`                                       | Keylo 邮箱验证接口  |
| `/oidc/authorize`、`/account/password-reset`、`/account/email-verification` | Console 公共页面    |
| `/setup`、`/sign-in`、管理台页面                                            | Console             |

OIDC 发现、JWKS、令牌等标准接口也须按实际对外协议配置转发至 Keylo。
产品安装使用 `/api/v1/bootstrap` 和 `/api/v1/installation`。

以下 Nginx 片段展示路径分流。替换 upstream 和静态目录，并在现有 HTTPS 服务中配置证书。

```nginx
root /srv/keylo-console/current/dist;
add_header Referrer-Policy "no-referrer" always;
add_header X-Frame-Options "DENY" always;
add_header Content-Security-Policy "frame-ancestors 'none'; base-uri 'self'; object-src 'none'" always;
add_header Cache-Control "no-store" always;

location ~ ^/(api/v1(?:/.*)?|v1/oidc/(?:authorize|login|consent)|v1/auth/(?:password-reset/(?:request|confirm)|email-verification/confirm))$ {
    proxy_pass http://keylo:2345;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
}
location /v1/ { return 404; }
location /api/ { return 404; }
location / { try_files $uri $uri/ /index.html; }
```

此片段仅包含 Console 所需路径。按部署需要增加发现、令牌和回调等协议入口。
公共页面禁止缓存和嵌入。完整 CSP 还需按实际构建限制脚本、样式和连接来源。
原生同意表单由 Keylo 验证请求后重定向至已注册回调。启用 `form-action` 时，应验证浏览器允许这些回调。
代理访问日志不得记录授权查询、凭据、Cookie 或请求体。仅信任受控代理传入的转发头。

OIDC 页面从地址片段读取授权字段后立即清除片段。登录使用表单提交至 `/v1/oidc/login`。
用户明确选择同意或拒绝后，浏览器向 `/v1/oidc/consent` 提交原生表单。
忘记密码链接在独立标签打开 `/account/password-reset`，不携带授权参数。
邮件中的恢复和验证链接使用 `#token=`。Console 清除片段后只在内存中使用该凭据。

## 本机联调

保持已有的 5173 Console 和 2345 Keylo 服务。开发代理原样转发上述 API，
页面路径由 5173 提供。设置 `KEYLO_API_ORIGIN` 时只填写无路径和凭据的服务来源。
Keylo 的公开 issuer 应指向浏览器访问的来源。通过实际客户端发起 OIDC 授权，
并使用隔离邮件服务检查恢复链接。浏览器测试默认后台无头运行。
