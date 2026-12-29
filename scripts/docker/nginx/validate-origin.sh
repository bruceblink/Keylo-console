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
