import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const validator = fileURLToPath(new URL('./validate-origin.sh', import.meta.url))

void test('OIDC 协议代理只开放精确路径', () => {
  const config = readFileSync(new URL('./admin.conf', import.meta.url), 'utf8')
  const forwarded = [
    ...config.matchAll(/location = (\S+) \{ include \/tmp\/keylo-console-api\.conf; \}/g),
  ].map((match) => match[1])
  for (const path of [
    '/v1/oidc/authorize',
    '/v1/oidc/login',
    '/v1/oidc/consent',
    '/v1/oidc/token',
    '/v1/oidc/userinfo',
    '/.well-known/openid-configuration',
    '/.well-known/jwks.json',
  ]) {
    assert.ok(forwarded.includes(path))
  }
  assert.match(config, /location \/v1\/ \{ return 404; \}/)
  assert.match(config, /location \/\.well-known\/ \{ return 404; \}/)
  assert.ok(!forwarded.includes('/v1/admin/token'))
})

function render(origin, dockerDns) {
  return spawnSync(
    'sh',
    ['-c', '. "$1"; render_keylo_api_config "$2" "$3"', 'sh', validator, origin, dockerDns],
    { encoding: 'utf8' },
  )
}

function validate(origin) {
  return spawnSync(
    'sh',
    ['-c', '. "$1"; validate_keylo_api_origin "$2"', 'sh', validator, origin],
    {
      encoding: 'utf8',
    },
  ).status
}

void test('仅允许无路径和凭据的 HTTP 来源', () => {
  for (const origin of ['http://keylo:2345', 'http://127.0.0.1', 'http://keylo.internal:80']) {
    assert.equal(validate(origin), 0)
  }
  for (const origin of [
    '',
    'https://keylo:2345',
    'http://user@keylo',
    'http://keylo/',
    'http://keylo/path',
    'http://keylo?query',
    'http://keylo#fragment',
    'http://keylo;return 200;',
    'http://keylo\ninclude x;',
    'http://keylo:0',
    'http://keylo:65536',
    'http://keylo:123456',
    'http://keylo:1:2',
    'http://-keylo',
    'http://keylo-',
    'http://keylo..internal',
    'http://keylo.',
    'http://:80',
    'http://[::1]:2345',
  ]) {
    assert.notEqual(validate(origin), 0)
  }
})

void test('仅显式启用 Docker DNS 时重新解析并保留原始请求 URI', () => {
  const staticConfig = render('http://keylo:2345', 'false')
  assert.equal(staticConfig.status, 0)
  assert.match(staticConfig.stdout, /proxy_pass http:\/\/keylo:2345;/)
  assert.doesNotMatch(staticConfig.stdout, /resolver /)

  const dynamicConfig = render('http://keylo:2345', 'true')
  assert.equal(dynamicConfig.status, 0)
  assert.match(dynamicConfig.stdout, /resolver 127\.0\.0\.11 valid=5s;/)
  assert.match(dynamicConfig.stdout, /set \$keylo_api_origin http:\/\/keylo:2345;/)
  assert.match(dynamicConfig.stdout, /proxy_pass \$keylo_api_origin\$request_uri;/)
  for (const header of [
    'proxy_set_header Host $http_host;',
    'proxy_set_header X-Forwarded-Proto $keylo_forwarded_proto;',
    'proxy_set_header X-Forwarded-For $remote_addr;',
  ]) {
    assert.ok(dynamicConfig.stdout.includes(header))
    assert.ok(staticConfig.stdout.includes(header))
  }
})

void test('动态解析仍校验来源且拒绝自定义解析器', () => {
  for (const flag of ['127.0.0.1', 'true;include bad;', 'TRUE', '']) {
    assert.notEqual(render('http://keylo:2345', flag).status, 0)
  }
  assert.notEqual(render('http://keylo/path', 'true').status, 0)
  assert.equal(render('', 'true').stdout, 'return 404;\n')
})

void test('两种代理配置均隐藏上游安全头并保留缓存保护', () => {
  const config = readFileSync(new URL('./admin.conf', import.meta.url), 'utf8')
  const nginx = readFileSync(new URL('./nginx.conf', import.meta.url), 'utf8')
  assert.equal(
    [...config.matchAll(/add_header X-Content-Type-Options\s+"nosniff"\s+always;/g)].length,
    1,
  )
  assert.match(config, /add_header Cache-Control \$keylo_cache_control always;/)
  assert.match(nginx, /default "no-store";/)
  for (const dockerDns of ['false', 'true']) {
    const result = render('http://keylo:2345', dockerDns)
    assert.equal(result.status, 0)
    assert.equal(
      [...result.stdout.matchAll(/proxy_hide_header X-Content-Type-Options;/g)].length,
      1,
    )
    assert.match(result.stdout, /proxy_hide_header Cache-Control;/)
    assert.doesNotMatch(result.stdout, /add_header X-Content-Type-Options/i)
  }
})
