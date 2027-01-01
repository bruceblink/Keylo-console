import { expect, type Page } from '@playwright/test'

import { failure } from './contract-server'
import { test } from './org-contract-cases'
import { etag, nextEtag, type OrgContractServer } from './org-contract-server'
import { orgLogin } from './org-contract-ui'

const path = '/platform/trust-domains'
const target = 'domain-platform'
const domain = { id: target, name: 'example.test', status: 'active' }

function install(api: OrgContractServer) {
  api.modules = ['organization-management', 'resources']
  api.platformPermissions = [
    'platform.private_ca.trust_domains.read',
    'platform.private_ca.trust_domains.write',
  ]
  let current = domain
  let version = etag
  let error: { status: number; code: string } | undefined
  api.override('GET', path, () => ({
    status: 200,
    json: { items: [current], pagination: { page: 1, page_size: 20, total: 1, total_pages: 1 } },
  }))
  api.override('GET', `${path}/${target}`, () => ({
    status: 200,
    headers: { ETag: version },
    json: current,
  }))
  api.override('PUT', `${path}/${target}/status`, (request) => {
    const headers = request.headers()
    const body = request.postDataJSON() as { status: string }
    api.writes.push({
      path: `/api/v1${path}/${target}/status`,
      key: headers['idempotency-key'],
      match: headers['if-match'],
      proof: headers['x-step-up-proof'],
      body,
    })
    if (
      !headers['idempotency-key'] ||
      headers['if-match'] !== version ||
      body.status !== 'disabled' ||
      Object.keys(body).length !== 1
    ) {
      return failure(400, 'validation_failed')
    }
    if (api.stepUp && !headers['x-step-up-proof']) {
      return failure(428, 'step_up_required', { verification_id: 'verify-org' })
    }
    if (error) {
      if (error.status === 412 || error.code === 'invalid_transition') {
        version = nextEtag
      }
      if (error.code === 'invalid_transition') {
        current = { ...current, status: 'disabled' }
      }
      return failure(error.status, error.code)
    }
    if (api.stepUp && headers['x-step-up-proof'] !== 'org-proof') {
      return failure(403, 'permission_denied')
    }
    current = { ...current, status: 'disabled' }
    version = nextEtag
    return { status: 200, headers: { ETag: version }, json: current }
  })
  return {
    fail: (value?: typeof error) => {
      error = value
    },
  }
}

async function open(page: Page) {
  await orgLogin(page)
  await page.goto('/platform/certificates/trust-domains')
  await page.getByRole('button', { name: `查看信任域详情 ${target}` }).press('Enter')
  const drawer = page.getByRole('dialog', { name: '信任域详情' })
  await expect(drawer.getByText(target, { exact: true })).toBeVisible()
  return drawer
}

test('platform trust domain disable requires read and write permissions', async ({
  page,
  orgApi,
}) => {
  install(orgApi)
  orgApi.platformPermissions = ['platform.private_ca.trust_domains.read']
  await orgLogin(page)
  await page.goto('/platform/certificates/trust-domains')
  await page.getByRole('button', { name: `查看信任域详情 ${target}` }).click()
  const drawer = page.getByRole('dialog', { name: '信任域详情' })
  await expect(drawer.getByText('example.test')).toBeVisible()
  await expect(drawer.getByRole('button', { name: '停用信任域' })).toHaveCount(0)
  expect(orgApi.writes).toHaveLength(0)
})

test('platform trust domain disable confirms effects and verifies the original request', async ({
  page,
  orgApi,
}) => {
  install(orgApi)
  orgApi.stepUp = true
  const drawer = await open(page)
  await page.setViewportSize({ width: 320, height: 800 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await drawer.getByRole('button', { name: '停用信任域' }).click()
  await expect(drawer.getByText(/停用后无法恢复/)).toBeVisible()
  await expect(drawer.getByText(/已有证书与工作负载绑定不会自动撤销/)).toBeVisible()
  await expect(drawer.getByRole('button', { name: '取消' })).toBeFocused()
  await drawer.getByRole('button', { name: '取消' }).click()
  expect(orgApi.writes).toHaveLength(0)
  await drawer.getByRole('button', { name: '停用信任域' }).click()
  await drawer.getByRole('button', { name: '确认停用' }).click()
  const verification = page.getByRole('dialog', { name: '确认敏感操作' })
  await verification.getByLabel('验证码').fill('123456')
  await verification.getByRole('button', { name: '完成验证' }).click()
  await expect(drawer.getByText('已停用', { exact: true })).toBeVisible()
  await expect(drawer.getByRole('button', { name: '停用信任域' })).toHaveCount(0)
  expect(orgApi.writes).toHaveLength(2)
  expect(orgApi.writes[0]?.body).toEqual({ status: 'disabled' })
  expect(orgApi.writes[1]).toEqual({ ...orgApi.writes[0], proof: 'org-proof' })
})

test('platform trust domain disable refreshes conflicts and queries the original receipt', async ({
  page,
  orgApi,
}) => {
  const state = install(orgApi)
  state.fail({ status: 412, code: 'version_conflict' })
  const drawer = await open(page)
  await drawer.getByRole('button', { name: '停用信任域' }).click()
  await drawer.getByRole('button', { name: '确认停用' }).click()
  await expect(drawer.getByText('记录已变化。请核对最新内容后重新确认。')).toBeVisible()
  await expect(drawer.getByRole('button', { name: '确认停用' })).toHaveCount(0)
  state.fail({ status: 503, code: 'unavailable' })
  orgApi.receiptStatus = 'unavailable'
  await drawer.getByRole('button', { name: '停用信任域' }).click()
  await drawer.getByRole('button', { name: '确认停用' }).click()
  const query = drawer.getByRole('button', { name: '查询结果' })
  await expect(query).toBeEnabled()
  const key = orgApi.writes[1]?.key
  expect(orgApi.writes[1]?.match).toBe(nextEtag)
  orgApi.receiptStatus = 'completed'
  await query.click()
  await expect
    .poll(() => orgApi.reads.filter((read) => read === `/operations/${key}`).length)
    .toBeGreaterThan(0)
  expect(orgApi.writes).toHaveLength(2)
})

test('platform trust domain disable handles invalid transition and revoked permission', async ({
  page,
  orgApi,
}) => {
  const state = install(orgApi)
  state.fail({ status: 409, code: 'invalid_transition' })
  const drawer = await open(page)
  await drawer.getByRole('button', { name: '停用信任域' }).click()
  await drawer.getByRole('button', { name: '确认停用' }).click()
  await expect(drawer.getByText('已停用', { exact: true })).toBeVisible()
  await expect(drawer.getByRole('button', { name: '停用信任域' })).toHaveCount(0)
  expect(orgApi.writes).toHaveLength(1)
})

test('platform trust domain disable clears confirmation when permission is revoked', async ({
  page,
  orgApi,
}) => {
  const state = install(orgApi)
  const drawer = await open(page)
  await drawer.getByRole('button', { name: '停用信任域' }).click()
  orgApi.platformPermissions = ['platform.private_ca.trust_domains.read']
  state.fail({ status: 403, code: 'permission_denied' })
  await drawer.getByRole('button', { name: '确认停用' }).click()
  await expect(page.getByRole('button', { name: `查看信任域详情 ${target}` })).toBeVisible()
  await expect(drawer).toHaveCount(0)
  expect(orgApi.writes).toHaveLength(1)
})

test('platform trust domain disable recovers original operation after verification', async ({
  page,
  orgApi,
}) => {
  const state = install(orgApi)
  orgApi.stepUp = true
  orgApi.receiptStatus = 'unavailable'
  state.fail({ status: 503, code: 'unavailable' })
  const drawer = await open(page)
  await drawer.getByRole('button', { name: '停用信任域' }).click()
  await drawer.getByRole('button', { name: '确认停用' }).click()
  const verification = page.getByRole('dialog', { name: '确认敏感操作' })
  await verification.getByLabel('验证码').fill('123456')
  await verification.getByRole('button', { name: '完成验证' }).click()
  const query = drawer.getByRole('button', { name: '查询结果' })
  await expect(query).toBeEnabled()
  expect(orgApi.writes).toHaveLength(2)
  expect(orgApi.writes[1]).toEqual({ ...orgApi.writes[0], proof: 'org-proof' })
  const key = orgApi.writes[0]?.key
  orgApi.receiptStatus = 'completed'
  await query.click()
  await expect
    .poll(() => orgApi.reads.filter((read) => read === `/operations/${key}`).length)
    .toBeGreaterThan(0)
  expect(orgApi.writes).toHaveLength(2)
})
