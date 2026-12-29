import assert from 'node:assert/strict'
import { basename } from 'node:path'
import test from 'node:test'

import productConfig from '../../apps/admin/vite.config.ts'

void test('仅显式生产构建生成依赖许可清单', () => {
  if (typeof productConfig !== 'function') {
    throw new Error('Vite 配置必须根据启动命令选择配置')
  }
  const previous = process.env.KEYLO_BUILD_LICENSES
  try {
    delete process.env.KEYLO_BUILD_LICENSES
    const build = { command: 'build' as const, mode: 'production', isPreview: false }
    assert.equal(productConfig(build).build?.license, undefined)
    process.env.KEYLO_BUILD_LICENSES = '1'
    assert.equal(productConfig(build).build?.license, true)
    assert.equal(productConfig({ ...build, command: 'serve' }).build?.license, undefined)
  } finally {
    if (previous === undefined) {
      delete process.env.KEYLO_BUILD_LICENSES
    } else {
      process.env.KEYLO_BUILD_LICENSES = previous
    }
  }
})

void test('CI 静态预览不转发 API，普通预览保留代理', () => {
  if (typeof productConfig !== 'function') {
    throw new Error('Vite 配置必须根据启动命令选择配置')
  }
  const env = { command: 'serve' as const, mode: 'production', isPreview: true }
  const preview = productConfig(env)
  assert.ok(preview.preview?.proxy)
  const isolated = productConfig({ ...env, mode: 'keylo-ci-preview' })
  assert.equal(isolated.server?.proxy, undefined)
  assert.equal(isolated.preview?.proxy, undefined)
})

void test('Vite 使用固定端口并通过代理访问 Keylo API', () => {
  if (typeof productConfig !== 'function') {
    throw new Error('Vite 配置必须根据启动命令选择配置')
  }
  const env = { command: 'serve' as const, mode: 'development', isPreview: false }
  const product = productConfig(env)
  assert.ok(product.server)
  assert.equal(product.server.port, 5173)
  assert.equal(product.server.strictPort, true)
  assert.ok(product.preview)
  assert.equal(product.preview.port, 5173)
  assert.equal(product.preview.strictPort, true)
  assert.deepEqual(product.preview.proxy, product.server.proxy)
  const proxyPatterns = Object.keys(product.preview.proxy ?? {}).map((key) => new RegExp(key))
  assert.ok(proxyPatterns.some((pattern) => pattern.test('/api/v1/session')))
  assert.ok(proxyPatterns.some((pattern) => pattern.test('/v1/oidc/authorize?client_id=test')))
  assert.ok(proxyPatterns.some((pattern) => pattern.test('/v1/auth/password-reset/confirm')))
  assert.ok(!proxyPatterns.some((pattern) => pattern.test('/v1/admin/token')))
  assert.ok(!proxyPatterns.some((pattern) => pattern.test('/api/rpc/admin')))
  assert.equal(basename(product.cacheDir ?? ''), '.vite-keylo-console')
  for (const mode of ['keylo-contract', 'keylo-check']) {
    const config = productConfig({ ...env, mode })
    assert.equal(config.cacheDir, product.cacheDir)
    assert.ok(config.server)
    assert.equal(config.server.port, 5173)
    assert.equal(config.server.strictPort, true)
  }
  assert.equal(
    basename(productConfig({ ...env, mode: 'other' }).cacheDir ?? ''),
    '.vite-keylo-console',
  )
})
