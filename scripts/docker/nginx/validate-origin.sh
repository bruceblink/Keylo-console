#!/bin/sh

# 仅接受内网 HTTP 来源。上游 HTTPS 由外层受控代理负责。
validate_keylo_api_origin() {
  case "$1" in
    http://*) authority=${1#http://} ;;
    *) return 1 ;;
  esac
  case "$authority" in
    ''|*[!a-zA-Z0-9.:-]*) return 1 ;;
  esac
  host=${authority%%:*}
  [ -n "$host" ] || return 1
  if [ "$host" != "$authority" ]; then
    port=${authority#*:}
    case "$port" in
      ''|*[!0-9]*|0*|??????*) return 1 ;;
    esac
    [ "$port" -le 65535 ] || return 1
  fi
  # 校验 DNS 标签，避免将配置语法或空标签写入 Nginx。
  printf '%s\n' "$host" | awk '
    length($0) > 253 { exit 1 }
    {
      n = split($0, labels, ".")
      for (i = 1; i <= n; i++) {
        if (length(labels[i]) < 1 || length(labels[i]) > 63 ||
            labels[i] !~ /^[a-zA-Z0-9][a-zA-Z0-9-]*$/ || labels[i] ~ /-$/) exit 1
      }
    }
  '
}

# 仅在明确启用时使用 Docker 内嵌 DNS。来源校验后才能写入配置。
render_keylo_api_config() {
  origin=$1
  docker_dns=$2
  case "$docker_dns" in
    true|false) ;;
    *) echo 'KEYLO_DOCKER_DNS must be true or false.' >&2; return 1 ;;
  esac
  if [ -z "$origin" ]; then
    printf '%s\n' 'return 404;'
    return
  fi
  if ! validate_keylo_api_origin "$origin"; then
    echo 'KEYLO_API_ORIGIN must be an HTTP origin without credentials, path, query or fragment.' >&2
    return 1
  fi
  if [ "$docker_dns" = true ]; then
    printf 'set $keylo_api_origin %s;\n' "$origin"
    cat <<'EOF'
resolver 127.0.0.11 valid=5s;
resolver_timeout 3s;
proxy_pass $keylo_api_origin$request_uri;
EOF
  else
    printf 'proxy_pass %s;\n' "$origin"
  fi
  cat <<'EOF'
proxy_set_header Host $http_host;
proxy_set_header X-Forwarded-Proto $keylo_forwarded_proto;
proxy_set_header X-Forwarded-For $remote_addr;
# 由服务器统一发送安全头和缓存策略，避免合并上游的重复响应头。
proxy_hide_header X-Content-Type-Options;
proxy_hide_header Cache-Control;
EOF
}
