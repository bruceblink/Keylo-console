#!/bin/sh
set -eu
umask 077

. /etc/nginx/keylo-console/validate-origin.sh

if [ -z "${KEYLO_API_ORIGIN:-}" ]; then
  printf '%s\n' 'return 404;' > /tmp/keylo-console-api.conf
else
  if ! validate_keylo_api_origin "$KEYLO_API_ORIGIN"; then
    echo 'KEYLO_API_ORIGIN must be an HTTP origin without credentials, path, query or fragment.' >&2
    exit 1
  fi
  # 来源已限制为主机名和端口，配置中的请求头变量保持为 Nginx 变量。
  printf 'proxy_pass %s;\n' "$KEYLO_API_ORIGIN" > /tmp/keylo-console-api.conf
  cat >> /tmp/keylo-console-api.conf <<'EOF'
proxy_set_header Host $http_host;
proxy_set_header X-Forwarded-Proto $keylo_forwarded_proto;
proxy_set_header X-Forwarded-For $remote_addr;
proxy_hide_header Cache-Control;
EOF
fi

exec "$@"
