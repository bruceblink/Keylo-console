import { expect, type Page } from '@playwright/test'

import { failure } from './contract-server'
import { test } from './org-contract-cases'
import { etag, nextEtag, type OrgContractServer } from './org-contract-server'
import { orgLogin } from './org-contract-ui'

const path = '/platform/certificates'
const target = 'cert-platform'
const certificate = {
  id: target,
  serial_number: 'serial-1',
  subject: 'CN=example',
  trust_domain: 'example.test',
  status: 'issued',
  not_before: '2026-01-01T00:00:00Z',
  not_after: '2027-01-01T00:00:00Z',
}

function install(api: OrgContractServer) {
  api.modules = ['organization-management', 'resources']
  api.platformPermissions = [
    'platform.private_ca.certificates.read',
    'platform.private_ca.certificates.write',
  ]
  let current = certificate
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
  api.override('PUT', `${path}/${target}/revocation`, (request) => {
    const headers = request.headers()
    const body = request.postDataJSON() as { reason: string }
    api.writes.push({
      path: `/api/v1${path}/${target}/revocation`,
      key: headers['idempotency-key'],
      match: headers['if-match'],
      proof: headers['x-step-up-proof'],
      body,
    })
    if (
      !headers['idempotency-key'] ||
      headers['if-match'] !== version ||
      !body.reason ||
      Object.keys(body).length !== 1
    ) {
      return failure(400, 'validation_failed')
    }
    if (api.stepUp && !headers['x-step-up-proof']) {
      return failure(428, 'step_up_required', { verification_id: 'verify-org' })
    }
    if (error) {
      if (error.status === 412) {
        version = nextEtag
      }
      if (error.code === 'invalid_transition') {
        current = { ...current, status: 'revoked' }
        version = nextEtag
      }
      return failure(error.status, error.code)
    }
    if (api.stepUp && headers['x-step-up-proof'] !== 'org-proof') {
      return failure(403, 'permission_denied')
    }
    current = { ...current, status: 'revoked' }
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
  await page.goto(path)
  await page.getByRole('button', { name: `查看证书详情 ${target}` }).press('Enter')
  const drawer = page.getByRole('dialog', { name: '证书详情' })
  await expect(drawer.getByText(target, { exact: true })).toBeVisible()
  return drawer
}

test('platform certificate revocation requires both permissions and keeps read-only list', async ({
  page,
  orgApi,
}) => {
  install(orgApi)
  orgApi.platformPermissions = ['platform.private_ca.certificates.read']
  await orgLogin(page)
  await page.goto(path)
  await expect(page.getByRole('cell', { name: 'serial-1' })).toBeVisible()
  await expect(page.getByRole('button', { name: /查看证书详情/ })).toHaveCount(0)
  expect(orgApi.writes).toHaveLength(0)
})

test('platform certificate revocation confirms impact and verifies the original request', async ({
  page,
  orgApi,
}) => {
  install(orgApi)
  orgApi.stepUp = true
  const drawer = await open(page)
  await page.setViewportSize({ width: 320, height: 800 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await drawer.getByRole('button', { name: '撤销证书' }).click()
  await expect(drawer.getByText(/撤销不可恢复/)).toBeVisible()
  await expect(drawer.getByRole('button', { name: '取消' })).toBeFocused()
  await drawer.getByRole('button', { name: '取消' }).click()
  expect(orgApi.writes).toHaveLength(0)
  await drawer.getByRole('button', { name: '撤销证书' }).click()
  await drawer.getByRole('button', { name: '确认撤销' }).click()
  await expect(drawer.getByText(/请输入有效的撤销原因/)).toBeVisible()
  await drawer.getByLabel('撤销原因').fill('  合成验收撤销原因  ')
  await drawer.getByRole('button', { name: '确认撤销' }).click()
  const verification = page.getByRole('dialog', { name: '确认敏感操作' })
  await verification.getByLabel('验证码').fill('123456')
  await verification.getByRole('button', { name: '完成验证' }).click()
  await expect(drawer.getByText('已撤销', { exact: true })).toBeVisible()
  await expect(drawer.getByRole('button', { name: '撤销证书' })).toHaveCount(0)
  expect(orgApi.writes).toHaveLength(2)
  expect(orgApi.writes[0]?.body).toEqual({ reason: '合成验收撤销原因' })
  expect(orgApi.writes[1]).toEqual({ ...orgApi.writes[0], proof: 'org-proof' })
})

test('platform certificate revocation conflict and unknown result never repeat a write', async ({
  page,
  orgApi,
}) => {
  const state = install(orgApi)
  state.fail({ status: 412, code: 'version_conflict' })
  const drawer = await open(page)
  await drawer.getByRole('button', { name: '撤销证书' }).click()
  await drawer.getByLabel('撤销原因').fill('合成原因')
  await drawer.getByRole('button', { name: '确认撤销' }).click()
  await expect(drawer.getByText('记录已变化。请核对最新内容后重新确认。')).toBeVisible()
  await expect(drawer.getByLabel('撤销原因')).toHaveCount(0)
  state.fail({ status: 503, code: 'unavailable' })
  orgApi.receiptStatus = 'unavailable'
  await drawer.getByRole('button', { name: '撤销证书' }).click()
  await drawer.getByLabel('撤销原因').fill('合成原因')
  await drawer.getByRole('button', { name: '确认撤销' }).click()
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

test('platform certificate revocation refreshes invalid transitions and clears revoked permission', async ({
  page,
  orgApi,
}) => {
  const state = install(orgApi)
  state.fail({ status: 409, code: 'invalid_transition' })
  const drawer = await open(page)
  await drawer.getByRole('button', { name: '撤销证书' }).click()
  await drawer.getByLabel('撤销原因').fill('合成原因')
  await drawer.getByRole('button', { name: '确认撤销' }).click()
  await expect(drawer.getByText('已撤销', { exact: true })).toBeVisible()
  await expect(drawer.getByRole('button', { name: '撤销证书' })).toHaveCount(0)
  expect(orgApi.writes).toHaveLength(1)
})

test('platform certificate revocation cancels verification without replay or retained reason', async ({
  page,
  orgApi,
}) => {
  install(orgApi)
  orgApi.stepUp = true
  const drawer = await open(page)
  await drawer.getByRole('button', { name: '撤销证书' }).click()
  await drawer.getByLabel('撤销原因').fill('合成原因')
  await drawer.getByRole('button', { name: '确认撤销' }).click()
  const verification = page.getByRole('dialog', { name: '确认敏感操作' })
  await verification.getByRole('button', { name: '取消' }).click()
  await expect(drawer.getByRole('button', { name: '撤销证书' })).toBeVisible()
  await drawer.getByRole('button', { name: '撤销证书' }).click()
  await expect(drawer.getByLabel('撤销原因')).toHaveValue('')
  expect(orgApi.writes).toHaveLength(1)
})

test('platform certificate revocation clears confirmation after write permission is removed', async ({
  page,
  orgApi,
}) => {
  const state = install(orgApi)
  const drawer = await open(page)
  await drawer.getByRole('button', { name: '撤销证书' }).click()
  await drawer.getByLabel('撤销原因').fill('合成原因')
  orgApi.platformPermissions = ['platform.private_ca.certificates.read']
  state.fail({ status: 403, code: 'permission_denied' })
  await drawer.getByRole('button', { name: '确认撤销' }).click()
  await expect(page.getByRole('cell', { name: 'serial-1' })).toBeVisible()
  await expect(drawer).toHaveCount(0)
  expect(orgApi.writes).toHaveLength(1)
})

test('platform certificate revocation recovers the original operation after verification', async ({
  page,
  orgApi,
}) => {
  const state = install(orgApi)
  orgApi.stepUp = true
  orgApi.receiptStatus = 'unavailable'
  state.fail({ status: 503, code: 'unavailable' })
  const drawer = await open(page)
  await drawer.getByRole('button', { name: '撤销证书' }).click()
  await drawer.getByLabel('撤销原因').fill('合成原因')
  await drawer.getByRole('button', { name: '确认撤销' }).click()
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
