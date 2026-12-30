import assert from 'node:assert/strict'
import test from 'node:test'

import { keyloApiProxy } from './keylo-proxy.ts'

void test('产品代理只转发原始 Keylo API 路径', () => {
  const entries = Object.entries(keyloApiProxy('http://127.0.0.1:2345'))
  const patterns = entries.map(([pattern]) => new RegExp(pattern))
  const matches = (url: string) => patterns.some((pattern) => pattern.test(url))

  for (const url of ['/api/v1', '/api/v1?x=1', '/api/v1/auth/session']) {
    assert.equal(matches(url), true)
  }
  for (const url of [
    '/v1/oidc/authorize?client_id=test',
    '/v1/oidc/login',
    '/v1/oidc/consent',
    '/v1/oidc/token',
    '/v1/oidc/userinfo',
    '/.well-known/openid-configuration',
    '/.well-known/jwks.json',
    '/v1/auth/password-reset/request',
    '/v1/auth/password-reset/confirm',
    '/v1/auth/email-verification/confirm',
  ]) {
    assert.equal(matches(url), true)
  }
  for (const url of [
    '/api/auth',
    '/api/rpc/admin',
    '/api/v10',
    '/other/api/v1',
    '/v1/admin/token',
    '/v1/oidc/authorize-extra',
    '/.well-known/jwks.json/other',
    '/v1/oidc/token-extra',
    '/v1/auth/password-reset/other',
    '/account/password-reset',
  ]) {
    assert.equal(matches(url), false)
  }
  for (const [, options] of entries) {
    assert.equal(options.target, 'http://127.0.0.1:2345')
    assert.equal('rewrite' in options, false)
    assert.equal('configure' in options, false)
  }
})

void test('产品代理拒绝包含凭据、路径、查询或片段的来源', () => {
  for (const origin of [
    'not a URL',
    'ftp://localhost',
    'http://example@localhost',
    'http://localhost/api',
    'http://localhost?query=1',
    'http://localhost#fragment',
  ]) {
    assert.throws(() => keyloApiProxy(origin), { message: /KEYLO_API_ORIGIN/ })
  }
  assert.equal(Object.values(keyloApiProxy('https://localhost/'))[0]!.target, 'https://localhost')
})
