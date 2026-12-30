#!/bin/sh
set -eu
umask 077

. /etc/nginx/keylo-console/validate-origin.sh

render_keylo_api_config "${KEYLO_API_ORIGIN:-}" "${KEYLO_DOCKER_DNS:-false}" \
  > /tmp/keylo-console-api.conf

exec "$@"
